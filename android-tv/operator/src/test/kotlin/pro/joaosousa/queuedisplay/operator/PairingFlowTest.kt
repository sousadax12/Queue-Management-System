package pro.joaosousa.queuedisplay.operator

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import dagger.hilt.android.testing.BindValue
import dagger.hilt.android.testing.HiltAndroidRule
import dagger.hilt.android.testing.HiltAndroidTest
import dagger.hilt.android.testing.HiltTestApplication
import dagger.hilt.android.testing.UninstallModules
import javax.inject.Inject
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import pro.joaosousa.queuedisplay.operator.auth.OperatorAuth
import pro.joaosousa.queuedisplay.operator.auth.OperatorAuthModule
import pro.joaosousa.queuedisplay.operator.FakeOperatorAuth.Companion.ORG
import pro.joaosousa.queuedisplay.operator.FakeOperatorAuth.Companion.SITE
import pro.joaosousa.queuedisplay.operator.pairing.FakeOperatorPairing
import pro.joaosousa.queuedisplay.operator.queues.FakeQueueSource.Companion.ANALISES
import pro.joaosousa.queuedisplay.operator.ui.TestTags
import pro.joaosousa.queuedisplay.tv.data.pairing.BoxClaim
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState
import pro.joaosousa.queuedisplay.tv.ui.pairing.PairingTags

/**
 * The operator box's pairing (task spec, question 1 "both"): the login screen offers a pairing code
 * beside email and password; a phone that pairs the box opens setup and home as today; the portal
 * unpairing it returns to the login screen.
 */
@OptIn(ExperimentalTestApi::class)
@HiltAndroidTest
@UninstallModules(OperatorAuthModule::class)
@RunWith(RobolectricTestRunner::class)
@Config(application = HiltTestApplication::class, qualifiers = "w1280dp-h720dp-land")
class PairingFlowTest {

    @BindValue
    @JvmField
    val auth: OperatorAuth = FakeOperatorAuth()

    @Inject
    lateinit var pairing: FakeOperatorPairing

    @get:Rule(order = 0)
    val hiltRule = HiltAndroidRule(this)

    @get:Rule(order = 1)
    val composeRule = createAndroidComposeRule<OperatorActivity>()

    @Before
    fun inject() = hiltRule.inject()

    @Test
    fun theLoginScreenOffersAPairingCodeBesideTheForm() {
        composeRule.onNodeWithText("Operator login").assertExists()
        composeRule.onNodeWithTag(TestTags.EMAIL).assertExists()
        composeRule.onNodeWithTag(TestTags.PAIRING_CODE).assertTextEquals("K7M 3QX")
    }

    @Test
    fun aPhonePairingTheBoxOpensSetupWithoutASignOutAndStopsPairing() {
        pairing.shown.value = PairingState.Paired("uid-box", ORG, SITE)
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag(TestTags.setupTile(ANALISES)).fetchSemanticsNodes().isNotEmpty() }

        composeRule.onNodeWithText("Select a queue:").assertExists()
        composeRule.onAllNodesWithTag(TestTags.SIGN_OUT).assertCountEquals(0)
        assertEquals(0, pairing.runningNow)
    }

    @Test
    fun theBoxGoesBackToTheLoginScreenWhenThePortalUnpairsIt() {
        pairing.claimOf("uid-box").value = BoxClaim(ORG, SITE)
        pairing.shown.value = PairingState.Paired("uid-box", ORG, SITE)
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag(TestTags.setupTile(ANALISES)).fetchSemanticsNodes().isNotEmpty() }

        pairing.shown.value = PairingState.ShowingCode("N4P8RW")
        pairing.claimOf("uid-box").value = null
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag(TestTags.EMAIL).fetchSemanticsNodes().isNotEmpty() }

        composeRule.onNodeWithTag(TestTags.PAIRING_CODE).assertTextEquals("N4P 8RW")
    }

    // The approved plan: the TV names the account it was added to for 60 seconds after pairing.
    @Test
    fun aPairedBoxNamesTheAccountOverSetupUntilTheBannerEnds() {
        pairing.noticeOf("uid-box").value = "Clínica Exemplo"
        pairing.shown.value = PairingState.Paired("uid-box", ORG, SITE)
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag(TestTags.setupTile(ANALISES)).fetchSemanticsNodes().isNotEmpty() }

        composeRule.onNodeWithTag(PairingTags.ACCOUNT_NAME).assertTextEquals("Clínica Exemplo")

        pairing.noticeOf("uid-box").value = null
        composeRule.waitForIdle()
        composeRule.onAllNodesWithTag(PairingTags.ACCOUNT_NAME).assertCountEquals(0)
    }

    @Test
    fun aStalledBoxFocusesNewPairingCodeForTheRemote() {
        composeRule.onNodeWithTag(TestTags.EMAIL).assertIsFocused()

        pairing.shown.value = PairingState.Stalled
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag(TestTags.PAIRING_RENEW).fetchSemanticsNodes().isNotEmpty() }
        composeRule.waitForIdle()

        composeRule.onNodeWithTag(TestTags.PAIRING_RENEW).assertIsFocused()
    }
}
