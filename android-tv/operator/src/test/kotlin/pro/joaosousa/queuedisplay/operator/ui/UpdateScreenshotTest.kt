package pro.joaosousa.queuedisplay.operator.ui

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.GraphicsMode
import pro.joaosousa.queuedisplay.operator.update.UpdateState

/** The self-updater's screen on the two TV sizes of [HomeScreenshotTest]. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class UpdateScreenshotTest {

    @get:Rule
    val composeRule = createComposeRule()

    private fun capture(name: String, state: UpdateState) {
        for ((size, qualifiers) in SIZES) {
            RuntimeEnvironment.setQualifiers(qualifiers)
            composeRule.setContent { OperatorTheme { UpdateScreen(state) } }
            // A paused clock keeps the spinner at its first frame.
            composeRule.mainClock.autoAdvance = false
            composeRule.onRoot().captureRoboImage("src/test/screenshots/update_${name}_$size.png")
        }
    }

    @Test
    fun downloading() = capture("downloading", UpdateState.Downloading("2.0.1", 43))

    @Test
    fun installing() = capture("installing", UpdateState.Installing("2.0.1"))

    private companion object {
        val SIZES = listOf(
            "1920x1080" to "w960dp-h540dp-land-xhdpi",
            "1280x720" to "w1280dp-h720dp-land-mdpi",
        )
    }
}
