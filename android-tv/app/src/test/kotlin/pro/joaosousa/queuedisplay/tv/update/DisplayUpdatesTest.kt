package pro.joaosousa.queuedisplay.tv.update

import java.io.IOException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import pro.joaosousa.queuedisplay.update.AppUpdater
import pro.joaosousa.queuedisplay.update.FakeApkInstaller
import pro.joaosousa.queuedisplay.update.FakeUpdateClock
import pro.joaosousa.queuedisplay.update.UpdateFinder
import pro.joaosousa.queuedisplay.update.UpdateFixtures

/** A display stays open for weeks: it has to look for a release again without being reopened. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
class DisplayUpdatesTest {

    @get:Rule
    val temp = TemporaryFolder()

    private val clock = FakeUpdateClock()

    // The published release is the running build, so each check is the feed and the manifest.
    private val transport = UpdateFixtures.transportOffering(1001, "2.0.0", artifact = TvUpdateModule.ARTIFACT)

    private fun updates(): DisplayUpdates {
        val config = UpdateFixtures.config(temp.root, versionCode = 1001, artifact = TvUpdateModule.ARTIFACT, unattended = true)
        return DisplayUpdates(AppUpdater(config, UpdateFinder(config, transport), transport, FakeApkInstaller(), clock))
    }

    @Test
    fun `checks when the display starts and again every six hours`() = runTest {
        backgroundScope.launch { updates().keepUpToDate() }
        runCurrent()
        assertEquals("the check at start", 2, transport.requests.size)

        clock.now = AppUpdater.RECHECK_MILLIS - 1
        advanceTimeBy(3 * DisplayUpdates.WAKE_MILLIS)
        runCurrent()
        assertEquals("nothing before six hours have passed", 2, transport.requests.size)

        clock.now = AppUpdater.RECHECK_MILLIS
        advanceTimeBy(DisplayUpdates.WAKE_MILLIS)
        runCurrent()
        assertEquals("the check after six hours", 4, transport.requests.size)
    }

    @Test
    fun `a display started without a network tries again after fifteen minutes`() = runTest {
        transport.failure = IOException("Unable to resolve host")
        backgroundScope.launch { updates().keepUpToDate() }
        runCurrent()
        assertEquals(1, transport.requests.size)

        transport.failure = null
        clock.now = AppUpdater.RETRY_MILLIS
        advanceTimeBy(DisplayUpdates.WAKE_MILLIS)
        runCurrent()
        assertEquals("the feed again, then the manifest", 3, transport.requests.size)
    }
}
