package ai.stateaction.capture.recorder.data

import ai.stateaction.capture.recorder.finalization.AtomicFiles
import ai.stateaction.capture.source_integrity.AndroidFdOps
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.zip.CRC32

/** Uncompressed, indexed MCAP writer. Record layout follows https://mcap.dev/spec. */
class MCAPWriter {
    private data class Position(val timestamp: Long, val offset: Long)
    private data class SummaryGroup(val type: Int, val offset: Long, val size: Long)

    private var file: File? = null
    private var descriptor: FileOutputStream? = null
    private var output: BufferedOutputStream? = null
    private var offset = 0L
    private val dataCrc = CRC32()
    private var writingData = true
    private var finished = false
    private var failure: Throwable? = null

    private val schemas = ArrayList<ByteArray>()
    private val channels = ArrayList<ByteArray>()
    private val totals = sortedMapOf<Int, Long>()
    private val summaryChunks = ArrayList<ByteArray>()
    private var total = 0L
    private var firstTime = Long.MAX_VALUE
    private var lastTime = 0L

    private val chunk = Bytes()
    private val positions = sortedMapOf<Int, MutableList<Position>>()
    private var chunkFirst = Long.MAX_VALUE
    private var chunkLast = 0L

    @Volatile var containerDurable = false
        private set
    @Volatile var finishedMcap: FinishedMcap? = null
        private set

    fun open(file: File, profile: String = "", library: String = "stateaction/capture_recorder"): Boolean {
        check(descriptor == null && !finished)
        return try {
            val raw = FileOutputStream(file)
            this.file = file
            descriptor = raw
            output = BufferedOutputStream(raw)
            send(MAGIC)
            record(HEADER, bytes { string(profile); string(library) })
            true
        } catch (error: Exception) {
            output?.let { runCatching { it.close() } }
            descriptor?.let { runCatching { it.close() } }
            output = null
            descriptor = null
            false
        }
    }

    fun addSchema(name: String, encoding: String, data: String): Int =
        addSchema(name, encoding, data.toByteArray(Charsets.UTF_8))

    fun addSchema(name: String, encoding: String, data: ByteArray): Int {
        require(schemas.size < MAX_DECLARATIONS && data.size <= MAX_SCHEMA_SIZE)
        val id = schemas.size + 1
        val payload = bytes {
            uint16(id)
            string(name)
            string(encoding)
            uint32(data.size)
            write(data)
        }
        record(SCHEMA, payload)
        schemas.add(payload)
        return id
    }

    fun addChannel(topic: String, messageEncoding: String, schemaId: Int, metadata: Map<String, String> = emptyMap()): Int {
        require(channels.size < MAX_DECLARATIONS && schemaId in 0..schemas.size)
        val id = channels.size + 1
        val tags = bytes { metadata.forEach { (key, value) -> string(key); string(value) } }
        val payload = bytes {
            uint16(id)
            uint16(schemaId)
            string(topic)
            string(messageEncoding)
            uint32(tags.size)
            write(tags)
        }
        record(CHANNEL, payload)
        channels.add(payload)
        totals[id] = 0L
        return id
    }

    fun addMessage(channelId: Int, logTime: Long, publishTime: Long, data: ByteArray, sequence: Int? = null) {
        check(output != null && !finished)
        require(channelId in totals && logTime >= 0L && publishTime >= 0L)
        require(data.size <= MAX_CHUNK_SIZE - MESSAGE_OVERHEAD)
        if (chunk.size() + data.size + MESSAGE_OVERHEAD > MAX_CHUNK_SIZE) flush()
        positions.getOrPut(channelId) { ArrayList() }.add(Position(logTime, chunk.size().toLong()))
        chunk.write(MESSAGE)
        chunk.uint64((22 + data.size).toLong())
        chunk.uint16(channelId)
        chunk.uint32(sequence ?: total.toInt())
        chunk.uint64(logTime)
        chunk.uint64(publishTime)
        chunk.write(data)
        chunkFirst = minOf(chunkFirst, logTime)
        chunkLast = maxOf(chunkLast, logTime)
        firstTime = minOf(firstTime, logTime)
        lastTime = maxOf(lastTime, logTime)
        totals[channelId] = totals.getValue(channelId) + 1L
        total++
        if (chunk.size() >= CHUNK_TARGET) flush()
    }

    fun forceFlushChunk() {
        if (finished) return
        flush()
        output?.flush()
    }

    private fun flush() {
        if (chunk.size() == 0) return
        check(summaryChunks.size < MAX_CHUNKS) { "MCAP chunk count exhausted" }
        val payload = chunk.toByteArray()
        val size = payload.size.toLong()
        val start = offset
        val chunkHeader = bytes {
            uint64(chunkFirst)
            uint64(chunkLast)
            uint64(size)
            uint32(CRC32().apply { update(payload) }.value.toInt())
            string("")
            uint64(size)
        }
        send(recordHeader(CHUNK, chunkHeader.size + payload.size))
        send(chunkHeader)
        send(payload)
        val end = offset
        val indexedChannels = bytes {
            positions.forEach { (id, entries) ->
                uint16(id)
                uint64(offset)
                record(MESSAGE_INDEX, bytes {
                    uint16(id)
                    uint32(entries.size * 16)
                    entries.forEach { position ->
                        uint64(position.timestamp)
                        uint64(position.offset)
                    }
                })
            }
        }
        summaryChunks.add(bytes {
            uint64(chunkFirst)
            uint64(chunkLast)
            uint64(start)
            uint64(end - start)
            uint32(indexedChannels.size)
            write(indexedChannels)
            uint64(offset - end)
            string("")
            uint64(size)
            uint64(size)
        })
        chunk.reset()
        positions.clear()
        chunkFirst = Long.MAX_VALUE
        chunkLast = 0L
    }

    fun finish() {
        failure?.let { throw it }
        if (finished) return
        val stream = output ?: return
        finished = true
        try {
            flush()
            writingData = false
            record(DATA_END, bytes { uint32(dataCrc.value.toInt()) })
            val summaryStart = offset
            val groups = listOfNotNull(
                group(SCHEMA, schemas),
                group(CHANNEL, channels),
                group(CHUNK_INDEX, summaryChunks),
                group(STATISTICS, listOf(statistics())),
            )
            val footerOffsets = offset
            groups.forEach { group ->
                record(SUMMARY_OFFSET, bytes {
                    write(group.type)
                    uint64(group.offset)
                    uint64(group.size)
                })
            }
            record(FOOTER, bytes {
                uint64(summaryStart)
                uint64(footerOffsets)
                uint32(0) // MCAP permits an omitted summary CRC.
            })
            send(MAGIC)
            stream.flush()
            val raw = checkNotNull(descriptor)
            raw.fd.sync()
            val identity = AndroidFdOps.finishedWriterIdentity(raw.fd)
            stream.close()
            val sealed = checkNotNull(file)
            sealed.parentFile?.let(AtomicFiles::syncDirectoryReporting)
            finishedMcap = FinishedMcap(sealed.name, identity)
            containerDurable = true
        } catch (error: Throwable) {
            failure = error
            runCatching { stream.close() }
            throw error
        } finally {
            output = null
            descriptor = null
        }
    }

    private fun group(type: Int, records: List<ByteArray>): SummaryGroup? {
        if (records.isEmpty()) return null
        val start = offset
        records.forEach { record(type, it) }
        return SummaryGroup(type, start, offset - start)
    }

    private fun statistics() = bytes {
        uint64(total)
        uint16(schemas.size)
        uint32(channels.size)
        uint32(0) // attachments
        uint32(0) // metadata
        uint32(summaryChunks.size)
        uint64(if (total == 0L) 0L else firstTime)
        uint64(lastTime)
        uint32(totals.size * 10)
        totals.forEach { (id, count) ->
            uint16(id)
            uint64(count)
        }
    }

    private fun record(type: Int, payload: ByteArray) {
        send(recordHeader(type, payload.size))
        send(payload)
    }

    private fun recordHeader(type: Int, size: Int) = bytes {
        write(type)
        uint64(size.toLong())
    }

    private fun send(value: ByteArray) {
        checkNotNull(output).write(value)
        offset += value.size
        if (writingData) dataCrc.update(value)
    }

    private class Bytes : ByteArrayOutputStream() {
        fun uint16(value: Int) { repeat(2) { write(value ushr (8 * it)) } }
        fun uint32(value: Int) { repeat(4) { write(value ushr (8 * it)) } }
        fun uint64(value: Long) { repeat(8) { write((value ushr (8 * it)).toInt()) } }
        fun string(value: String) {
            val encoded = value.toByteArray(Charsets.UTF_8)
            uint32(encoded.size)
            write(encoded, 0, encoded.size)
        }

        override fun write(value: ByteArray) = write(value, 0, value.size)
    }

    private companion object {
        const val HEADER = 0x01
        const val FOOTER = 0x02
        const val SCHEMA = 0x03
        const val CHANNEL = 0x04
        const val MESSAGE = 0x05
        const val CHUNK = 0x06
        const val MESSAGE_INDEX = 0x07
        const val CHUNK_INDEX = 0x08
        const val STATISTICS = 0x0B
        const val SUMMARY_OFFSET = 0x0E
        const val DATA_END = 0x0F
        val MAGIC = byteArrayOf(0x89.toByte(), 0x4D, 0x43, 0x41, 0x50, 0x30, 0x0D, 0x0A)
        const val MESSAGE_OVERHEAD = 31
        const val CHUNK_TARGET = 1024 * 1024
        const val MAX_CHUNK_SIZE = 16 * 1024 * 1024
        const val MAX_SCHEMA_SIZE = 256 * 1024
        const val MAX_DECLARATIONS = 128
        const val MAX_CHUNKS = 65_536

        fun bytes(write: Bytes.() -> Unit): ByteArray = Bytes().apply(write).toByteArray()
    }
}
