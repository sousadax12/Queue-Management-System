package pro.joaosousa.queuedisplay.tv.ui.pairing

import androidx.compose.foundation.layout.Box
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.GraphicsMode
import pro.joaosousa.queuedisplay.tv.domain.BuildInfo
import pro.joaosousa.queuedisplay.tv.domain.display.DisplayState
import pro.joaosousa.queuedisplay.tv.domain.display.PlaylistState
import pro.joaosousa.queuedisplay.tv.domain.model.Device
import pro.joaosousa.queuedisplay.tv.domain.model.Queue
import pro.joaosousa.queuedisplay.tv.ui.debug.DebugDisplayScreen
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme

/**
 * The banner naming the account for a minute after pairing (approved plan), over what a just-paired display
 * box shows today, on the two TV sizes.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AccountBannerScreenshotTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val justPaired = DisplayState.Claimed(
        uid = "tvLisboa01uidBBBBBBBBBBBBB",
        device = Device("tvLisboa01uidBBBBBBBBBBBBB", "site_lisboa_Wd2e", null, "TV K7M3QX", null),
        site = null,
        screenId = null,
        screen = null,
        playlist = PlaylistState.None,
        queues = listOf(Queue("q_a", "site_lisboa_Wd2e", "A", 1, 0xf007, 0xff3f51b5L, 0xffffffffL, "", 0.0, 1.0, 60.0)),
    )

    private fun capture(name: String, accountName: String) {
        for ((size, qualifiers) in SIZES) {
            RuntimeEnvironment.setQualifiers(qualifiers)
            composeRule.setContent {
                QueueDisplayTheme {
                    Box {
                        DebugDisplayScreen(justPaired, "Queue Display", BuildInfo("0.1.0", 1, "debug"))
                        AccountBanner(accountName)
                    }
                }
            }
            composeRule.onRoot().captureRoboImage("src/test/screenshots/account_banner_${name}_$size.png")
        }
    }

    @Test
    fun overAJustPairedDisplay() = capture("display", "Clínica Exemplo")

    // media-api keeps up to 100 characters of the account's name; this one has 100.
    @Test
    fun aLongNameWrapsWhole() = capture(
        "long_name",
        "Clínica Dentária e Centro de Fisioterapia da Doutora Maria Fernanda Albuquerque de Vasconcelos, Lda.",
    )

    private companion object {
        val SIZES = listOf(
            "1920x1080" to "w960dp-h540dp-land-xhdpi",
            "1280x720" to "w1280dp-h720dp-land-mdpi",
        )
    }
}
