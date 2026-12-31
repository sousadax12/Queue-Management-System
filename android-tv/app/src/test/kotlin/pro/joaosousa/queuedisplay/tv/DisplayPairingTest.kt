package pro.joaosousa.queuedisplay.tv

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import dagger.hilt.android.testing.HiltAndroidRule
import dagger.hilt.android.testing.HiltAndroidTest
import dagger.hilt.android.testing.HiltTestApplication
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingCode
import pro.joaosousa.queuedisplay.tv.ui.pairing.PairingTags

/** Display app: the unclaimed state shows the pairing screen (task spec), with the code the box created. */
@OptIn(ExperimentalTestApi::class)
@HiltAndroidTest
@RunWith(RobolectricTestRunner::class)
@Config(application = HiltTestApplication::class)
class DisplayPairingTest {

    @get:Rule(order = 0)
    val hiltRule = HiltAndroidRule(this)

    @get:Rule(order = 1)
    val composeRule = createAndroidComposeRule<DisplayActivity>()

    @Before
    fun resetFakes() = FakePairingGateway.reset()

    @Test
    fun anUnclaimedBoxShowsTheCodeItCreated() {
        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithTag(PairingTags.CODE).fetchSemanticsNodes().isNotEmpty()
        }

        val created = FakePairingGateway.createdCodes.single()
        composeRule.onNodeWithTag(PairingTags.CODE).assertTextEquals(PairingCode.grouped(created))
        assertEquals(1, FakePairingGateway.createdCodes.size)
    }
}
