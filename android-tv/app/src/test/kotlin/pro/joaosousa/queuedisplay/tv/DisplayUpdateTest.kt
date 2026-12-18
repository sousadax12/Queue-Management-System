package pro.joaosousa.queuedisplay.tv

import android.os.Looper
import androidx.activity.viewModels
import androidx.test.core.app.ActivityScenario
import dagger.hilt.android.testing.BindValue
import dagger.hilt.android.testing.HiltAndroidRule
import dagger.hilt.android.testing.HiltAndroidTest
import dagger.hilt.android.testing.HiltTestApplication
import dagger.hilt.android.testing.UninstallModules
import java.io.File
import java.nio.file.Files
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import pro.joaosousa.queuedisplay.tv.display.DisplayViewModel
import pro.joaosousa.queuedisplay.tv.domain.display.DisplayState
import pro.joaosousa.queuedisplay.tv.update.TvUpdateModule
import pro.joaosousa.queuedisplay.update.ApkInstaller
import pro.joaosousa.queuedisplay.update.FakeApkInstaller
import pro.joaosousa.queuedisplay.update.FakeUpdateClock
import pro.joaosousa.queuedisplay.update.FakeUpdateTransport
import pro.joaosousa.queuedisplay.update.UpdateClock
import pro.joaosousa.queuedisplay.update.UpdateConfig
import pro.joaosousa.queuedisplay.update.UpdateFixtures
import pro.joaosousa.queuedisplay.update.UpdateModule
import pro.joaosousa.queuedisplay.update.UpdateTransport

/**
 * The real activity with a newer release published: the display's own APK reaches the installer
 * while the screen carries on, and a box that would ask for a confirmation downloads nothing.
 */
@HiltAndroidTest
@UninstallModules(UpdateModule::class, TvUpdateModule::class)
@RunWith(RobolectricTestRunner::class)
@Config(application = HiltTestApplication::class)
class DisplayUpdateTest {

    private val downloads: File = Files.createTempDirectory("tv-updates").toFile()
    private val fakeTransport = UpdateFixtures.transportOffering(1007, "2.0.1", artifact = TvUpdateModule.ARTIFACT)
    private val fakeInstaller = FakeApkInstaller()

    @BindValue
    @JvmField
    val config: UpdateConfig = UpdateFixtures.config(downloads, artifact = TvUpdateModule.ARTIFACT, unattended = true)

    @BindValue
    @JvmField
    val transport: UpdateTransport = fakeTransport

    @BindValue
    @JvmField
    val installer: ApkInstaller = fakeInstaller

    @BindValue
    @JvmField
    val clock: UpdateClock = FakeUpdateClock()

    @get:Rule
    val hiltRule = HiltAndroidRule(this)

    @After
    fun cleanUp() {
        downloads.deleteRecursively()
    }

    @Test
    fun aNewerReleaseIsInstalledWhileTheDisplayCarriesOn() {
        ActivityScenario.launch(DisplayActivity::class.java).use { scenario ->
            waitUntil { fakeInstaller.installed.isNotEmpty() }

            assertArrayEquals(UpdateFixtures.APK, fakeInstaller.installed.single())
            assertEquals(apkUrl(), fakeTransport.requests.last())
            scenario.onActivity { activity ->
                assertEquals(DisplayState.Unclaimed(FakeDataModule.UID), activity.viewModelState())
            }
        }
    }

    @Test
    fun aBoxThatWouldAskForAConfirmationDownloadsNothing() {
        fakeInstaller.blocker = "Android 11 asks for a confirmation on every install"

        ActivityScenario.launch(DisplayActivity::class.java).use { scenario ->
            waitUntil { fakeTransport.requests.size == 2 }
            settle()

            assertTrue(fakeInstaller.installed.isEmpty())
            assertTrue(fakeTransport.requests.none { it == apkUrl() })
            scenario.onActivity { activity ->
                assertEquals(DisplayState.Unclaimed(FakeDataModule.UID), activity.viewModelState())
            }
        }
    }

    private fun apkUrl() = UpdateFixtures.apkUrl("operator-v2.0.1", TvUpdateModule.ARTIFACT)

    /** The updater hops to an IO thread for its files, so the main looper is pumped while waiting. */
    private fun waitUntil(condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + TIMEOUT_MILLIS
        while (!condition()) {
            assertTrue("Timed out; requests so far: ${fakeTransport.requests}", System.currentTimeMillis() < deadline)
            settle()
        }
    }

    private fun settle() {
        Thread.sleep(20)
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun DisplayActivity.viewModelState(): DisplayState {
        val vm: DisplayViewModel by viewModels()
        return vm.state.value
    }

    private companion object {
        const val TIMEOUT_MILLIS = 10_000L
    }
}
