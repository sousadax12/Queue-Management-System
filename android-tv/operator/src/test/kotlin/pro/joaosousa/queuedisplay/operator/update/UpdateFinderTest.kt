package pro.joaosousa.queuedisplay.operator.update

import java.io.File
import java.io.IOException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.APK
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.FEED_URL
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.apkUrl
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.config
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.feed
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.manifest
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.manifestUrl
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.release
import pro.joaosousa.queuedisplay.operator.update.UpdateFixtures.transportOffering

class UpdateFinderTest {

    private val dir = File("unused")

    private fun find(transport: FakeUpdateTransport, config: UpdateConfig = config(dir)) =
        runBlocking { UpdateFinder(config, transport).find() }

    @Test
    fun `offers a release with a higher versionCode`() {
        val update = find(transportOffering(1007, "2.0.1"))

        assertEquals(
            AvailableUpdate(1007, "2.0.1", apkUrl("operator-v2.0.1"), sha256Of(APK), APK.size.toLong()),
            update,
        )
    }

    @Test
    fun `the running build and older ones are not updates`() {
        assertNull(find(transportOffering(1001, "2.0.0")))
        assertNull(find(transportOffering(1000, "1.9.9")))
    }

    @Test
    fun `a release this box's Android can't run is not offered`() {
        val transport = transportOffering(1007, "2.0.1").apply {
            texts[manifestUrl("operator-v2.0.1")] = manifest(1007, "2.0.1", minSdk = 29)
        }

        assertNull(find(transport, config(dir, sdkInt = 28)))
        assertEquals(1007L, find(transport, config(dir, sdkInt = 29))?.versionCode)
    }

    @Test
    fun `no stable release means no update and no manifest request`() {
        val transport = FakeUpdateTransport().apply {
            texts[FEED_URL] = feed(release("operator-v2.1.0-rc.1", "2026-12-22T10:00:00Z", prerelease = true))
        }

        assertNull(find(transport))
        assertEquals(listOf(FEED_URL), transport.requests)
    }

    @Test
    fun `a manifest naming a file the release doesn't have is a format error`() {
        val transport = transportOffering(1007, "2.0.1").apply {
            texts[manifestUrl("operator-v2.0.1")] = manifest(1007, "9.9.9")
        }

        assertThrows(UpdateFormatException::class.java) { find(transport) }
    }

    @Test
    fun `plain http downloads are refused in a release build`() {
        val transport = FakeUpdateTransport().apply {
            texts[FEED_URL] = feed(release("operator-v2.0.1", "2026-12-20T10:00:00Z")).replace("https://", "http://")
        }

        assertThrows(UpdateFormatException::class.java) { find(transport) }
        assertEquals(listOf(FEED_URL), transport.requests)
    }

    @Test
    fun `an oversized APK is refused before any download`() {
        val transport = transportOffering(1007, "2.0.1").apply {
            texts[manifestUrl("operator-v2.0.1")] = manifest(1007, "2.0.1", size = UpdateFinder.MAX_APK_BYTES + 1)
        }

        assertThrows(UpdateFormatException::class.java) { find(transport) }
    }

    @Test
    fun `a network failure is passed on`() {
        val transport = FakeUpdateTransport().apply { failure = IOException("offline") }

        assertThrows(IOException::class.java) { find(transport) }
    }
}
