package ai.stateaction.capture.upload

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import stateaction.capture.Me
import stateaction.capture.PartsSigned
import stateaction.capture.ReceiptsResult
import stateaction.capture.UploadSuccess

class ControlClientTest {
    private val clock = FakeClock()

    private fun bundle(rev: Long, owner: String = OWNER, vararg c: StoredCookie) =
        SessionBundle(owner, ORIGIN, rev, c.toList().ifEmpty { listOf(StoredCookie("a", "1", "/", true, null)) })

    @Test fun originMustBeHttpsUnlessExplicitEmulatorLoopback() {
        assertEquals("https://tim-work-pc.taila68f99.ts.net:8444", OriginPolicy.normalize("https://Tim-Work-PC.taila68f99.ts.net:8444/", false))
        assertEquals("https://api.test", OriginPolicy.normalize("https://api.test:443", false))
        for (bad in listOf("http://api.test", "http://127.0.0.1:3024", "ftp://x", "https://u:p@x.test", "https://x.test/path", "https://x.test?q=1", "")) {
            assertThrows(bad, PlanException::class.java) { OriginPolicy.normalize(bad, false) }
        }
        assertEquals("http://10.0.2.2:3024", OriginPolicy.normalize("http://10.0.2.2:3024", true))
        assertThrows(PlanException::class.java) { OriginPolicy.normalize("http://api.test", true) }
    }

    private fun lease(jar: SessionJar, owner: String = OWNER) = jar.lease(owner, ORIGIN)!!

    @Test fun anOlderCookieBundleNeverOverwritesANewerNativeRotation() {
        val store = MemorySessionStore()
        val jar = SessionJar(store, clock)
        assertTrue(jar.replaceIfNewer(bundle(1)))
        assertTrue(jar.ingest(lease(jar), listOf("a=2; Path=/; Secure")))
        assertEquals(2L, store.bundle!!.revision)
        assertFalse("stale Dart push is refused", jar.replaceIfNewer(bundle(1)))
        assertFalse("equal revision with different content is refused", jar.replaceIfNewer(bundle(2, c = arrayOf(StoredCookie("a", "other", "/", true, null)))))
        assertEquals("2", store.bundle!!.cookies.single().value)
        assertTrue(jar.replaceIfNewer(bundle(3, c = arrayOf(StoredCookie("a", "9", "/", true, null)))))
        // A different owner always replaces (a new binding), never merges.
        assertTrue(jar.replaceIfNewer(bundle(1, OTHER)))
        assertEquals(OTHER, store.bundle!!.ownerId)
    }

    @Test fun bindOutcomesDistinguishReplaceIdenticalStaleAndConflict() {
        val jar = SessionJar(MemorySessionStore(), clock)
        assertEquals(SessionJar.Bind.REPLACE, jar.assess(bundle(2)))
        jar.replaceIfNewer(bundle(2))
        assertEquals(SessionJar.Bind.IDENTICAL, jar.assess(bundle(2)))
        assertEquals(SessionJar.Bind.STALE, jar.assess(bundle(1)))
        assertEquals(SessionJar.Bind.CONFLICT, jar.assess(bundle(2, c = arrayOf(StoredCookie("a", "x", "/", true, null)))))
        assertEquals(SessionJar.Bind.REPLACE, jar.assess(bundle(3)))
        assertEquals(SessionJar.Bind.REPLACE, jar.assess(bundle(1, OTHER)))
    }

    @Test fun cookiesGoOnlyToTheExactOriginAndOwnerAndSecureOnlyOverHttps() {
        val jar = SessionJar(MemorySessionStore(bundle(1, c = arrayOf(StoredCookie("__Secure-s", "v", "/api", true, null)))), clock)
        val l = lease(jar)
        assertEquals("__Secure-s=v", jar.cookieHeader(l, "/api/v1/me"))
        assertNull(jar.cookieHeader(l, "/other"))
        assertNull("another origin has no lease", jar.lease(OWNER, "https://other.test"))
        assertNull("another owner has no lease", jar.lease(OTHER, ORIGIN))
        val expired = SessionJar(MemorySessionStore(bundle(1, c = arrayOf(StoredCookie("a", "v", "/", false, clock.now - 1)))), clock)
        assertNull(expired.cookieHeader(lease(expired), "/api"))
    }

    @Test fun setCookieHandlingMatchesTheDartJarRules() {
        val store = MemorySessionStore(bundle(1, c = arrayOf(StoredCookie("keep", "k", "/", true, null), StoredCookie("gone", "g", "/", true, null))))
        val jar = SessionJar(store, clock)
        val l = lease(jar)
        assertFalse("Domain-only header changes nothing", jar.ingest(l, listOf("keep=x; Domain=api.test; Path=/")))
        assertFalse("__Secure- without Secure refused", jar.ingest(l, listOf("__Secure-n=v; Path=/")))
        assertEquals(1L, store.bundle!!.revision)
        assertTrue(jar.ingest(l, listOf("gone=; Max-Age=0; Path=/", "keep=k2; Max-Age=60; Path=/; Secure")))
        val cookies = store.bundle!!.cookies
        assertEquals(listOf("keep"), cookies.map { it.name })
        assertEquals("k2", cookies.single().value)
        assertEquals(clock.now + 60_000, cookies.single().expiresAtMs)
    }

    @Test fun aDomainCookieIsSkippedAloneAndTheRotatedSessionStillApplies() {
        val store = MemorySessionStore(bundle(1, c = arrayOf(StoredCookie("session", "old", "/", true, null))))
        val jar = SessionJar(store, clock)
        // The first cookie carries Domain (skipped); the rotated session after it must still be stored.
        assertTrue(jar.ingest(lease(jar), listOf("tracker=t; Domain=api.test; Path=/; Secure", "session=rotated; Path=/; Secure")))
        val cookies = store.bundle!!.cookies.associate { it.name to it.value }
        assertEquals(mapOf("session" to "rotated"), cookies)
        assertEquals(2L, store.bundle!!.revision)
    }

    @Test fun aLateResponseAfterLogoutOrAnOwnerSwitchCannotWriteAuthRotation() {
        val store = MemorySessionStore()
        val jar = SessionJar(store, clock)
        jar.replaceIfNewer(bundle(1))
        val oldA = lease(jar)
        // Logout: nothing to write into.
        jar.clear()
        assertFalse(jar.ingest(oldA, listOf("a=late; Path=/; Secure")))
        assertNull(store.bundle)
        // A -> B -> A: the new A session is a different epoch; the old A request must not touch it.
        jar.replaceIfNewer(bundle(1))
        val staleA = lease(jar)
        jar.replaceIfNewer(bundle(1, OTHER))
        jar.replaceIfNewer(bundle(1))
        assertEquals(OWNER, store.bundle!!.ownerId)
        assertNull("old A request reads no cookie from the newer A session", jar.cookieHeader(staleA, "/api"))
        assertFalse(jar.ingest(staleA, listOf("a=evil; Path=/; Secure")))
        assertEquals("1", store.bundle!!.cookies.single().value)
        assertEquals(1L, store.bundle!!.revision)
    }

    @Test fun aNewerRevisionOfTheSameSessionWinsOverALateResponse() {
        val store = MemorySessionStore()
        val jar = SessionJar(store, clock)
        jar.replaceIfNewer(bundle(1))
        val l = lease(jar)
        jar.replaceIfNewer(bundle(2, c = arrayOf(StoredCookie("a", "dart-newer", "/", true, null))))
        assertFalse(jar.ingest(l, listOf("a=late; Path=/; Secure")))
        assertEquals("dart-newer", store.bundle!!.cookies.single().value)
    }

    @Test fun anOwnerSwitchDuringARequestNeitherSendsTheForeignCookieNorTakesItsRotation() {
        val r = Rig(java.nio.file.Files.createTempDirectory("sa57").toFile(), 250)
        r.bindOwner()
        val client = ControlClient(ORIGIN, OWNER, r.jar, r.backend, CancelToken(), PART)
        // B binds while A's request is in flight, and the response rotates a cookie.
        r.backend.duringControl = { r.jar.replaceIfNewer(SessionBundle(OTHER, ORIGIN, 1, listOf(StoredCookie("__Secure-better-auth.session_token", "b-token", "/", true, null)))) }
        r.backend.responseSetCookies = listOf("__Secure-better-auth.session_token=a-rotated; Path=/; Secure")
        client.getPlan(FILE_ID)
        assertEquals("b-token", r.session.bundle!!.cookies.single().value)
        assertEquals(OTHER, r.session.bundle!!.ownerId)
        // A's next request is refused locally: B's credential is never sent for A.
        r.backend.duringControl = {}
        r.backend.responseSetCookies = emptyList()
        val before = r.backend.calls.size
        val e = assertThrows(ControlException::class.java) { client.getPlan(FILE_ID) }
        assertEquals(ControlKind.STALE_SESSION, e.kind)
        assertEquals(before, r.backend.calls.size)
        assertTrue(r.backend.controlHeaders.none { it["cookie"]?.contains("b-token") == true })
    }

    @Test fun anOldARequestCannotUseOrWriteANewerAAfterBSession() {
        val r = Rig(java.nio.file.Files.createTempDirectory("sa57").toFile(), 250)
        r.bindOwner()
        val client = ControlClient(ORIGIN, OWNER, r.jar, r.backend, CancelToken(), PART)
        client.me() // pins the first A session
        r.jar.replaceIfNewer(SessionBundle(OTHER, ORIGIN, 1, listOf(StoredCookie("__Secure-better-auth.session_token", "b", "/", true, null))))
        r.jar.replaceIfNewer(SessionBundle(OWNER, ORIGIN, 1, listOf(StoredCookie("__Secure-better-auth.session_token", "a2", "/", true, null))))
        val before = r.backend.calls.size
        assertEquals(ControlKind.STALE_SESSION, assertThrows(ControlException::class.java) { client.getPlan(FILE_ID) }.kind)
        assertEquals(before, r.backend.calls.size)
        // A fresh client for the new A session works and its cookie is a2.
        ControlClient(ORIGIN, OWNER, r.jar, r.backend, CancelToken(), PART).me()
        assertEquals("__Secure-better-auth.session_token=a2", r.backend.controlHeaders.last()["cookie"])
    }

    @Test fun lateBinaryMeCannotAuthorizeAfterAnOwnerGenerationChange() {
        val r = Rig(java.nio.file.Files.createTempDirectory("sa191-me").toFile(), 250)
        r.bindOwner()
        val client = ControlClient(ORIGIN, OWNER, r.jar, r.backend, CancelToken(), PART)
        r.backend.duringControl = {
            r.jar.replaceIfNewer(bundle(1, OTHER))
            r.backend.responseSetCookies = listOf("a=stale; Path=/; Secure")
        }
        assertEquals(ControlKind.STALE_SESSION, assertThrows(ControlException::class.java) { client.me() }.kind)
        assertEquals(OTHER, r.jar.bundle()?.ownerId)
        assertEquals("1", r.jar.bundle()?.cookies?.single()?.value)
    }

    @Test fun binaryMeRefusesMissingNameAndUnorderedRolesButAllowsPending() {
        val r = Rig(java.nio.file.Files.createTempDirectory("sa191-me").toFile(), 250)
        r.bindOwner()
        val client = ControlClient(ORIGIN, OWNER, r.jar, r.backend, CancelToken(), PART)
        fun transform(f: (Me.Builder) -> Unit) {
            r.backend.transformControlResponse = { response ->
                val me = Me.parseFrom(response.body).toBuilder()
                f(me)
                HttpResponse(200, me.build().toByteArray(), emptyList(), UploadControlCodec.MEDIA_TYPE)
            }
        }
        transform { it.setAccess(Me.Access.newBuilder().setStatus("pending")) }
        assertFalse(client.me().activeCollector)
        transform { it.setUser(it.user.toBuilder().clearName()) }
        assertEquals("malformed_me", assertThrows(ControlException::class.java) { client.me() }.code)
        transform { it.setAccess(Me.Access.newBuilder().setStatus("active").addRoles("customer").addRoles("collector")) }
        assertEquals("malformed_me", assertThrows(ControlException::class.java) { client.me() }.code)
    }

    @Test fun cleartextProviderUrlsAreLoopbackOnly() {
        val p = testPlan(250)
        fun ok(url: String) = SignedPart.parseAll(signBody(p, url), p, listOf(2), true).size == 1
        fun bad(url: String) = assertThrows(url, PlanException::class.java) { SignedPart.parseAll(signBody(p, url), p, listOf(2), true) }
        assertTrue(ok("http://10.0.2.2:9000/x?sig=1"))
        assertTrue(ok("http://localhost:9000/x?sig=1"))
        assertTrue(ok("http://127.0.0.1/x"))
        bad("http://evil.example/x?sig=1")
        bad("http://127.0.0.1@evil.example/x")
        bad("http://evil.example:80/10.0.2.2")
        bad("ftp://10.0.2.2/x")
        assertThrows(PlanException::class.java) { SignedPart.parseAll(signBody(p, "http://10.0.2.2:9000/x"), p, listOf(2), false) }
    }

    private fun signBody(p: UploadPlan, url: String): org.json.JSONObject {
        val part = org.json.JSONObject().put("partNumber", 2).put("method", "PUT").put("url", url)
            .put("headers", org.json.JSONObject().put("content-length", p.partLength(2).toString()))
            .put("offsetBytes", p.partOffset(2).toString()).put("lengthBytes", p.partLength(2).toString())
            .put("expiresAt", Rfc3339.format(clock.now + 3_600_000))
        return org.json.JSONObject().put("transportEpoch", p.transportEpoch).put("parts", org.json.JSONArray().put(part))
    }

    @Test fun errorsMapToStableKindsWithoutSecrets() {
        val r = Rig(java.nio.file.Files.createTempDirectory("sa57").toFile(), 250)
        r.bindOwner()
        val client = ControlClient(ORIGIN, OWNER, r.jar, r.backend, CancelToken(), PART)
        assertEquals(OWNER, client.me().userId)
        assertEquals(r.plan.fileId, client.getPlan(FILE_ID).fileId)
        r.backend.meStatus = 401
        assertEquals(ControlKind.AUTH, assertThrows(ControlException::class.java) { client.me() }.kind)
        r.backend.serverEpoch = 2
        val conflict = assertThrows(ControlException::class.java) { client.reconcile(FILE_ID, 1) }
        assertEquals(ControlKind.CONFLICT, conflict.kind)
        assertFalse(conflict.message!!.contains("http"))
        assertThrows(ControlException::class.java) { client.getPlan("../../etc") }
    }

    @Test fun signRefusesPartsOutsideTheRequest() {
        val r = Rig(java.nio.file.Files.createTempDirectory("sa57").toFile(), 250)
        r.bindOwner()
        val client = ControlClient(ORIGIN, OWNER, r.jar, r.backend, CancelToken(), PART)
        val signed = client.sign(r.plan, listOf(1, 3), false)
        assertEquals(listOf(1, 3), signed.map { it.partNumber })
        assertEquals(50L, signed[1].lengthBytes)
    }

    private fun controlRig(): Pair<Rig, ControlClient> {
        val r = Rig(java.nio.file.Files.createTempDirectory("upload-control").toFile(), 250)
        r.bindOwner()
        return r to ControlClient(ORIGIN, OWNER, r.jar, r.backend, CancelToken(), PART)
    }

    private fun HttpResponse.withBody(message: UploadSuccess): HttpResponse =
        HttpResponse(status, message.toByteArray(), setCookies, contentType)

    @Test fun uploadPlanRequiresProtobufContentTypeAndExpectedEnvelope() {
        val (r, client) = controlRig()
        val invalidResponses: List<Pair<String, (HttpResponse) -> HttpResponse>> = listOf(
            "unexpected_content_type" to { response ->
                HttpResponse(response.status, response.body, response.setCookies, "application/json")
            },
            "malformed_envelope" to { response ->
                response.withBody(UploadSuccess.newBuilder().setSigned(PartsSigned.getDefaultInstance()).build())
            },
            "malformed_envelope" to { response ->
                response.withBody(UploadSuccess.getDefaultInstance())
            },
            "malformed_envelope" to { response ->
                HttpResponse(response.status, byteArrayOf(18, 5, 10), response.setCookies, response.contentType)
            },
            "response_too_large" to { response ->
                HttpResponse(response.status, ByteArray(Limits.MAX_CONTROL_RESPONSE_BYTES + 1), response.setCookies, response.contentType)
            },
        )
        for ((code, transform) in invalidResponses) {
            r.backend.transformControlResponse = transform
            val e = assertThrows(ControlException::class.java) { client.getPlan(FILE_ID) }
            assertEquals(ControlKind.PERMANENT, e.kind)
            assertEquals(code, e.code)
        }
        r.backend.transformControlResponse = { HttpResponse(it.status, it.body, it.setCookies, "Application/X-Protobuf; charset=binary") }
        assertEquals(r.plan, client.getPlan(FILE_ID))
    }

    @Test fun uploadedPlanRejectsUint64OutsideTheLegacyBounds() {
        val (r, client) = controlRig()
        r.backend.transformControlResponse = { response ->
            val data = UploadSuccess.parseFrom(response.body)
            response.withBody(data.toBuilder().setPlan(data.plan.toBuilder().setSizeBytes(-1L)).build())
        }
        assertEquals("plan_invalid", assertThrows(ControlException::class.java) { client.getPlan(FILE_ID) }.code)
    }

    @Test fun signedFirstPartRequiresAnExplicitZeroOffset() {
        val (r, client) = controlRig()
        assertEquals(0L, client.sign(r.plan, listOf(1), false).single().offsetBytes)
        r.backend.transformControlResponse = { response ->
            val data = UploadSuccess.parseFrom(response.body)
            val signed = data.signed.toBuilder().setParts(0, data.signed.getParts(0).toBuilder().clearOffsetBytes())
            response.withBody(data.toBuilder().setSigned(signed).build())
        }
        assertEquals("plan_invalid", assertThrows(ControlException::class.java) { client.sign(r.plan, listOf(1), false) }.code)
    }

    @Test fun receiptsAcceptExactCoverageAcrossBothListsAndRejectInvalidAcknowledgements() {
        val (r, client) = controlRig()
        r.backend.etags[1] = "one"
        r.backend.etags[2] = "two"
        val first = ReceiptEntry(1, "one", PART)
        val second = ReceiptEntry(2, "two", PART)
        client.receipts(r.plan, listOf(first))
        client.receipts(r.plan, listOf(first, second)) // Part 1 is replayed while part 2 is newly journaled.
        fun ack(epoch: Int, journaled: List<Int>, already: List<Int>): ReceiptsResult =
            ReceiptsResult.newBuilder().setTransportEpoch(epoch)
                .addAllJournaled(journaled).addAllAlreadyJournaled(already).build()
        for ((code, result) in listOf(
            "epoch_changed" to ack(2, listOf(1), listOf(2)),
            "receipts_invalid" to ack(1, listOf(1), emptyList()),
            "receipts_invalid" to ack(1, listOf(1), listOf(2, 3)),
            "receipts_invalid" to ack(1, listOf(1, 1), listOf(2)),
            "receipts_invalid" to ack(1, listOf(1), listOf(1, 2)),
        )) {
            r.backend.transformControlResponse = { it.withBody(UploadSuccess.newBuilder().setReceipts(result).build()) }
            val e = assertThrows(ControlException::class.java) { client.receipts(r.plan, listOf(first, second)) }
            assertEquals(ControlKind.PERMANENT, e.kind)
            assertEquals(code, e.code)
        }
    }
}
