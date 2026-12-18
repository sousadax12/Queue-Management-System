package pro.joaosousa.queuedisplay.update

import java.io.File
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import pro.joaosousa.queuedisplay.update.UpdateFixtures.APK
import pro.joaosousa.queuedisplay.update.UpdateFixtures.FEED_URL
import pro.joaosousa.queuedisplay.update.UpdateFixtures.TV_ARTIFACT
import pro.joaosousa.queuedisplay.update.UpdateFixtures.apkUrl
import pro.joaosousa.queuedisplay.update.UpdateFixtures.config
import pro.joaosousa.queuedisplay.update.UpdateFixtures.manifest
import pro.joaosousa.queuedisplay.update.UpdateFixtures.manifestUrl
import pro.joaosousa.queuedisplay.update.UpdateFixtures.transportOffering

class AppUpdaterTest {

    @get:Rule
    val temp = TemporaryFolder()

    private val installer = FakeApkInstaller()
    private val clock = FakeUpdateClock()
    private val dir: File get() = File(temp.root, "updates")

    private fun updater(transport: FakeUpdateTransport, config: UpdateConfig = config(dir), installer: ApkInstaller = this.installer) =
        AppUpdater(config, UpdateFinder(config, transport), transport, installer, clock)

    private fun AppUpdater.check() = runBlocking { checkIfDue() }

    @Test
    fun `downloads, verifies and installs a newer release`() {
        val transport = transportOffering(1007, "2.0.1")
        val updater = updater(transport)

        val outcome = updater.check()

        assertEquals(UpdateOutcome.Installed("2.0.1"), outcome)
        assertEquals(1, installer.installed.size)
        assertArrayEquals(APK, installer.installed.single())
        assertEquals(listOf(FEED_URL, manifestUrl("operator-v2.0.1"), apkUrl("operator-v2.0.1")), transport.requests)
        // Android is about to stop the app: the update screen stays up.
        assertEquals(UpdateState.Installing("2.0.1"), updater.state.value)
    }

    @Test
    fun `an up-to-date box installs nothing and shows nothing`() {
        val updater = updater(transportOffering(1001, "2.0.0"))

        assertEquals(UpdateOutcome.UpToDate, updater.check())
        assertTrue(installer.installed.isEmpty())
        assertEquals(UpdateState.Idle, updater.state.value)
    }

    @Test
    fun `without a feed the updater is off`() {
        val transport = transportOffering(1007, "2.0.1")

        assertEquals(UpdateOutcome.Disabled, updater(transport, config(dir, feedUrl = "")).check())
        assertTrue(transport.requests.isEmpty())
    }

    @Test
    fun `a download that doesn't match the release's SHA-256 is never installed`() {
        val tampered = APK.copyOf().also { it[100] = (it[100] + 1).toByte() }
        val transport = transportOffering(1007, "2.0.1").apply { files[apkUrl("operator-v2.0.1")] = tampered }
        val updater = updater(transport)

        val outcome = updater.check()

        assertTrue(outcome.toString(), outcome is UpdateOutcome.DownloadFailed)
        assertTrue(installer.installed.isEmpty())
        assertEquals(UpdateState.Idle, updater.state.value)
        assertEquals("nothing is kept from the bad download", emptyList<String>(), dir.list().orEmpty().toList())
    }

    @Test
    fun `a download larger than the manifest says is refused`() {
        val transport = transportOffering(1007, "2.0.1").apply {
            texts[manifestUrl("operator-v2.0.1")] = manifest(1007, "2.0.1", size = APK.size - 1L)
        }

        assertTrue(updater(transport).check() is UpdateOutcome.DownloadFailed)
        assertTrue(installer.installed.isEmpty())
    }

    @Test
    fun `an offline box carries on and retries after fifteen minutes`() {
        val transport = transportOffering(1007, "2.0.1").apply { failure = IOException("Unable to resolve host") }
        val updater = updater(transport)

        assertTrue(updater.check() is UpdateOutcome.CheckFailed)
        assertEquals(UpdateState.Idle, updater.state.value)

        transport.failure = null
        clock.now += AppUpdater.RETRY_MILLIS - 1
        assertEquals(UpdateOutcome.Skipped, updater.check())
        clock.now += 1
        assertEquals(UpdateOutcome.Installed("2.0.1"), updater.check())
    }

    @Test
    fun `a malformed feed is a failed check`() {
        val transport = FakeUpdateTransport().apply { texts[FEED_URL] = """{"message":"API rate limit exceeded"}""" }

        assertTrue(updater(transport).check() is UpdateOutcome.CheckFailed)
    }

    @Test
    fun `a refused install returns to the app and is not retried for six hours`() {
        installer.result = InstallResult.Failed("Install status 3: aborted by the user")
        val transport = transportOffering(1007, "2.0.1")
        val updater = updater(transport)

        assertEquals(UpdateOutcome.InstallFailed("2.0.1", "Install status 3: aborted by the user"), updater.check())
        assertEquals(UpdateState.Idle, updater.state.value)

        // The system dialog closing brings the activity back to the front: no second prompt.
        assertEquals(UpdateOutcome.Skipped, updater.check())
        clock.now += AppUpdater.RECHECK_MILLIS
        installer.result = InstallResult.Installed
        assertEquals(UpdateOutcome.Installed("2.0.1"), updater.check())
        assertEquals("the verified APK is kept and not downloaded twice", 1, transport.requests.count { it == apkUrl("operator-v2.0.1") })
        assertEquals(2, installer.installed.size)
    }

    @Test
    fun `an unattended app downloads nothing while the box would ask for a confirmation`() {
        val transport = transportOffering(1007, "2.0.1")
        installer.blocker = "Android 11 asks for a confirmation on every install"
        val updater = updater(transport, config(dir, unattended = true))

        val outcome = updater.check()

        assertEquals(UpdateOutcome.InstallFailed("2.0.1", "Android 11 asks for a confirmation on every install"), outcome)
        assertEquals(listOf(FEED_URL, manifestUrl("operator-v2.0.1")), transport.requests)
        assertTrue(installer.installed.isEmpty())
        assertEquals(UpdateState.Idle, updater.state.value)
    }

    @Test
    fun `an unattended app installs when the box installs silently`() {
        val updater = updater(transportOffering(1007, "2.0.1"), config(dir, unattended = true))

        assertEquals(UpdateOutcome.Installed("2.0.1"), updater.check())
        assertArrayEquals(APK, installer.installed.single())
    }

    @Test
    fun `an attended app installs even when the box will ask for a confirmation`() {
        installer.blocker = "Android 11 asks for a confirmation on every install"
        val updater = updater(transportOffering(1007, "2.0.1"))

        assertEquals(UpdateOutcome.Installed("2.0.1"), updater.check())
        assertEquals(1, installer.installed.size)
    }

    @Test
    fun `the tv display takes its own build from a release that holds both apps`() {
        val tvApk = ByteArray(50_000) { (it % 113).toByte() }
        val transport = transportOffering(1007, "2.0.1").apply {
            texts[manifestUrl("operator-v2.0.1", TV_ARTIFACT)] = manifest(1007, "2.0.1", tvApk, artifact = TV_ARTIFACT)
            files[apkUrl("operator-v2.0.1", TV_ARTIFACT)] = tvApk
        }
        val updater = updater(transport, config(dir, artifact = TV_ARTIFACT, unattended = true))

        assertEquals(UpdateOutcome.Installed("2.0.1"), updater.check())
        assertArrayEquals(tvApk, installer.installed.single())
        assertEquals(listOf("queue-display-tv-1007.apk"), dir.list().orEmpty().toList())
    }

    @Test
    fun `a leftover from an older attempt is replaced`() {
        dir.mkdirs()
        File(dir, "queue-operator-1005.apk").writeBytes(byteArrayOf(1, 2, 3))
        File(dir, "queue-operator-1007.apk").writeBytes(byteArrayOf(4, 5, 6)) // a corrupt copy of the wanted version
        val updater = updater(transportOffering(1007, "2.0.1"))

        assertEquals(UpdateOutcome.Installed("2.0.1"), updater.check())
        assertArrayEquals(APK, installer.installed.single())
        assertEquals(listOf("queue-operator-1007.apk"), dir.list().orEmpty().toList())
    }

    @Test
    fun `the screen follows the download and the install`() = runTest {
        val gate = CompletableDeferred<InstallResult>()
        val seen = mutableListOf<UpdateState>()
        val updater = updater(
            transportOffering(1007, "2.0.1"),
            installer = object : ApkInstaller {
                override fun silentInstallBlocker(): String? = null

                override suspend fun install(apk: File): InstallResult = gate.await()
            },
        )
        val collector = async { updater.state.collect { seen += it } }
        val run = async { updater.checkIfDue() }

        withTimeout(10_000) { while (updater.state.value != UpdateState.Installing("2.0.1")) yield() }
        // A second trigger while one is running does nothing.
        assertEquals(UpdateOutcome.Skipped, updater.checkIfDue())
        gate.complete(InstallResult.Failed("declined"))
        run.await()
        withTimeout(10_000) { while (updater.state.value != UpdateState.Idle) yield() }
        yield()
        collector.cancel()

        assertFalse(seen.any { it is UpdateState.Downloading && it.percent !in 0..100 })
        assertEquals(UpdateState.Idle, seen.first())
        assertTrue(seen.contains(UpdateState.Installing("2.0.1")))
        assertEquals(UpdateState.Idle, seen.last())
    }
}
