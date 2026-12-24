package ai.stateaction.capture.upload

import com.google.protobuf.InvalidProtocolBufferException
import org.json.JSONArray
import org.json.JSONObject
import stateaction.capture.PartsSigned
import stateaction.capture.ReceiptsResult
import stateaction.capture.UploadPlan as WireUploadPlan
import stateaction.capture.UploadSuccess

internal object UploadControlCodec {
    const val MEDIA_TYPE = "application/x-protobuf"

    fun decode(response: HttpResponse, expected: UploadSuccess.DataCase): UploadSuccess {
        val mediaType = response.contentType?.substringBefore(';')?.trim()
        if (!MEDIA_TYPE.equals(mediaType, ignoreCase = true)) {
            throw ControlException(ControlKind.PERMANENT, response.status, "unexpected_content_type")
        }
        val success = try {
            UploadSuccess.parseFrom(response.body)
        } catch (_: InvalidProtocolBufferException) {
            throw ControlException(ControlKind.PERMANENT, response.status, "malformed_envelope")
        }
        if (success.dataCase != expected) {
            throw ControlException(ControlKind.PERMANENT, response.status, "malformed_envelope")
        }
        return success
    }

    // Reuse the transport-plan and signed-range checks used by the existing JSON boundaries.
    fun plan(value: WireUploadPlan): JSONObject = JSONObject()
        .put("fileId", value.fileId)
        .put("recordingId", value.recordingId)
        .put("role", value.role)
        .put("sizeBytes", value.sizeBytes.toULong().toString())
        .put("sha256", value.sha256)
        .put("transportEpoch", value.transportEpoch)
        .put("partSizeBytes", value.partSizeBytes.toULong().toString())
        .put("partCount", value.partCount)
        .put("state", value.state)
        .put("transportExpiresAt", value.transportExpiresAt)

    fun signed(value: PartsSigned): JSONObject {
        val parts = JSONArray()
        for (part in value.partsList) {
            val item = JSONObject()
                .put("partNumber", part.partNumber)
                .put("method", part.method)
                .put("url", part.url)
                .put("headers", JSONObject(part.headersMap))
                .put("lengthBytes", part.lengthBytes.toULong().toString())
                .put("expiresAt", part.expiresAt)
            if (part.hasOffsetBytes()) item.put("offsetBytes", part.offsetBytes.toULong().toString())
            parts.put(item)
        }
        return JSONObject().put("transportEpoch", value.transportEpoch).put("parts", parts)
    }

    fun validateReceipts(value: ReceiptsResult, plan: UploadPlan, submitted: List<ReceiptEntry>) {
        if (value.transportEpoch != plan.transportEpoch) {
            throw ControlException(ControlKind.PERMANENT, 200, "epoch_changed")
        }
        if (value.journaledCount + value.alreadyJournaledCount != submitted.size) {
            throw ControlException(ControlKind.PERMANENT, 200, "receipts_invalid")
        }
        val expected = submitted.map { it.partNumber }.toSet()
        val covered = (value.journaledList + value.alreadyJournaledList).toSet()
        if (covered.size != submitted.size || covered != expected || covered.any { it !in 1..plan.partCount }) {
            throw ControlException(ControlKind.PERMANENT, 200, "receipts_invalid")
        }
    }
}
