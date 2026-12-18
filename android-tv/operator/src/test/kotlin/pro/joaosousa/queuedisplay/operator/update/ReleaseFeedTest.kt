package pro.joaosousa.queuedisplay.operator.update

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.feed
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.manifest
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.manifestUrl
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.release

class ReleaseFeedTest {

    @Test
    fun `picks the most recently published stable operator release`() {
        val json = feed(
            release("operator-v2.0.1", "2026-12-19T10:00:00Z"),
            release("operator-v2.0.2", "2026-12-20T10:00:00Z"),
            release("operator-v2.0.0", "2026-12-18T10:00:00Z"),
        )

        val newest = ReleaseFeed.newestStable(json)

        assertEquals("operator-v2.0.2", newest?.tag)
        assertEquals(manifestUrl("operator-v2.0.2"), newest?.manifestUrl)
        assertEquals(
            "${UpdateFixtures.DOWNLOADS}/operator-v2.0.2/queue-operator-2.0.2.apk",
            newest?.assets?.get("queue-operator-2.0.2.apk"),
        )
    }

    @Test
    fun `pre-releases and drafts are never offered`() {
        val json = feed(
            release("operator-v2.1.0-rc.1", "2026-12-22T10:00:00Z", prerelease = true),
            release("operator-v2.0.9", "2026-12-21T10:00:00Z", draft = true),
            release("operator-v2.0.1", "2026-12-19T10:00:00Z"),
        )

        assertEquals("operator-v2.0.1", ReleaseFeed.newestStable(json)?.tag)
    }

    @Test
    fun `releases of other apps are ignored`() {
        val json = feed(
            release("tv-v1.4.0", "2026-12-22T10:00:00Z", assets = listOf("queue-tv-1.4.0.apk", ReleaseFeed.MANIFEST_ASSET)),
            release("operator-v2.0.1", "2026-12-19T10:00:00Z"),
        )

        assertEquals("operator-v2.0.1", ReleaseFeed.newestStable(json)?.tag)
    }

    @Test
    fun `a release without a manifest is skipped`() {
        // operator-v2.0.0 was published before the updater existed.
        val json = feed(
            release("operator-v2.0.0", "2026-12-18T20:48:01Z", assets = listOf("queue-operator-2.0.0.apk", "queue-operator-2.0.0.apk.sha256")),
        )

        assertNull(ReleaseFeed.newestStable(json))
    }

    @Test
    fun `an empty feed has no release`() {
        assertNull(ReleaseFeed.newestStable("[]"))
    }

    @Test
    fun `entries of the wrong shape are skipped`() {
        val json = """[42, {"tag_name": 7}, {"tag_name":"operator-v2.0.3","draft":false,"prerelease":false}, """ +
            release("operator-v2.0.1", "2026-12-19T10:00:00Z") + "]"

        assertEquals("operator-v2.0.1", ReleaseFeed.newestStable(json)?.tag)
    }

    @Test
    fun `a feed that is not a list of releases is a format error`() {
        // GitHub answers a rate-limited request with an object.
        assertThrows(UpdateFormatException::class.java) { ReleaseFeed.newestStable("""{"message":"API rate limit exceeded"}""") }
        assertThrows(UpdateFormatException::class.java) { ReleaseFeed.newestStable("<html>") }
    }

    @Test
    fun `reads the manifest the release workflow writes`() {
        val sha = "AB".repeat(32)

        val parsed = ReleaseFeed.parseManifest(
            """{"versionCode":1007,"versionName":"2.0.1","minSdk":26,"apk":"queue-operator-2.0.1.apk","sha256":"$sha","size":31457280}""",
        )

        assertEquals(UpdateManifest(1007, "2.0.1", 26, "queue-operator-2.0.1.apk", "ab".repeat(32), 31_457_280), parsed)
    }

    @Test
    fun `a manifest with a missing or malformed field is a format error`() {
        val good = manifest(1007, "2.0.1")
        val bad = listOf(
            "not json",
            "[]",
            good.replace("\"versionCode\":1007", "\"versionCode\":\"1007x\""),
            good.replace("\"versionCode\":1007", "\"versionCode\":0"),
            good.replace("\"versionName\":\"2.0.1\"", "\"versionName\":\"\""),
            good.replace("\"minSdk\":26,", ""),
            good.replace("queue-operator-2.0.1.apk", "../other/app.apk"),
            good.replace("queue-operator-2.0.1.apk", "queue-operator-2.0.1.zip"),
            manifest(1007, "2.0.1", sha256 = "abc"),
            manifest(1007, "2.0.1", size = 0),
        )

        for (json in bad) {
            assertThrows(json, UpdateFormatException::class.java) { ReleaseFeed.parseManifest(json) }
        }
    }
}
