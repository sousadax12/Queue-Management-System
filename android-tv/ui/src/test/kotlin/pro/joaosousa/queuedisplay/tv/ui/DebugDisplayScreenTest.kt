package pro.joaosousa.queuedisplay.tv.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import pro.joaosousa.queuedisplay.tv.domain.BuildInfo
import pro.joaosousa.queuedisplay.tv.domain.display.DisplayState
import pro.joaosousa.queuedisplay.tv.ui.debug.DebugDisplayScreen
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme

@RunWith(RobolectricTestRunner::class)
class DebugDisplayScreenTest {

    @get:Rule
    val composeRule = createComposeRule()

    private val build = BuildInfo("0.1.0", 1, "debug")

    @Test
    fun failedShowsWhyAndWhenItRetries() {
        composeRule.setContent { QueueDisplayTheme { DebugDisplayScreen(DisplayState.Failed("Offline", 15_000), "Queue Display", build) } }

        composeRule.onNodeWithText("Can't read the display config").assertIsDisplayed()
        composeRule.onNodeWithText("Offline").assertIsDisplayed()
        composeRule.onNodeWithText("Retrying in 15 s").assertIsDisplayed()
    }
}
