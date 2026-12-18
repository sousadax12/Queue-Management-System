package pro.joaosousa.queuedisplay.operator

import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import dagger.hilt.android.testing.BindValue
import dagger.hilt.android.testing.HiltAndroidRule
import dagger.hilt.android.testing.HiltAndroidTest
import dagger.hilt.android.testing.HiltTestApplication
import dagger.hilt.android.testing.UninstallModules
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.CompletableDeferred
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import pro.joaosousa.queuedisplay.operator.auth.OperatorAuth
import pro.joaosousa.queuedisplay.operator.auth.OperatorAuthModule
import pro.joaosousa.queuedisplay.operator.ui.TestTags
import pro.joaosousa.queuedisplay.operator.update.OperatorUpdateModule
import pro.joaosousa.queuedisplay.update.ApkInstaller
import pro.joaosousa.queuedisplay.update.FakeUpdateClock
import pro.joaosousa.queuedisplay.update.InstallResult
import pro.joaosousa.queuedisplay.update.UpdateClock
import pro.joaosousa.queuedisplay.update.UpdateConfig
import pro.joaosousa.queuedisplay.update.UpdateFixtures
import pro.joaosousa.queuedisplay.update.UpdateModule
import pro.joaosousa.queuedisplay.update.UpdateTransport

/**
 * The real activity with a newer release published: the update screen takes over at launch, the
 * verified APK reaches the installer, and a refused install hands the screen back to the app.
 */
@HiltAndroidTest
@UninstallModules(OperatorAuthModule::class, UpdateModule::class, OperatorUpdateModule::class)
@RunWith(RobolectricTestRunner::class)
@Config(application = HiltTestApplication::class, qualifiers = "w1280dp-h720dp-land")
class UpdateFlowTest {

    private val downloads: File = Files.createTempDirectory("operator-updates").toFile()

    /** Holds the install open, as Android does while it works or waits for the operator. */
    private val installResult = CompletableDeferred<InstallResult>()
    private val handedOver = CompletableDeferred<ByteArray>()

    @BindValue
    @JvmField
    val auth: OperatorAuth = FakeOperatorAuth()

    @BindValue
    @JvmField
    val config: UpdateConfig = UpdateFixtures.config(downloads)

    @BindValue
    @JvmField
    val transport: UpdateTransport = UpdateFixtures.transportOffering(1007, "2.0.1")

    @BindValue
    @JvmField
    val installer: ApkInstaller = object : ApkInstaller {
        override fun silentInstallBlocker(): String? = null

        override suspend fun install(apk: File): InstallResult {
            handedOver.complete(apk.readBytes())
            return installResult.await()
        }
    }

    @BindValue
    @JvmField
    val clock: UpdateClock = FakeUpdateClock()

    @get:Rule(order = 0)
    val hiltRule = HiltAndroidRule(this)

    @get:Rule(order = 1)
    val composeRule = createAndroidComposeRule<OperatorActivity>()

    @After
    fun cleanUp() {
        downloads.deleteRecursively()
    }

    @Test
    fun aNewerReleaseTakesOverTheScreenAndARefusedInstallGivesItBack() {
        composeRule.waitUntil(TIMEOUT_MILLIS) { handedOver.isCompleted }
        composeRule.waitUntil(TIMEOUT_MILLIS) {
            composeRule.onAllNodesWithText("Installing. The app will close; if it does not come back, open it again.")
                .fetchSemanticsNodes().isNotEmpty()
        }

        composeRule.onNodeWithText("Updating to version 2.0.1").assertExists()
        composeRule.onNodeWithText("Operator login").assertDoesNotExist()
        assertArrayEquals(UpdateFixtures.APK, handedOver.getCompleted())

        installResult.complete(InstallResult.Failed("Install status 3: aborted by the user"))

        composeRule.waitUntil(TIMEOUT_MILLIS) { composeRule.onAllNodesWithTag(TestTags.UPDATE).fetchSemanticsNodes().isEmpty() }
        composeRule.onNodeWithText("Operator login").assertExists()
    }

    private companion object {
        const val TIMEOUT_MILLIS = 10_000L
    }
}
