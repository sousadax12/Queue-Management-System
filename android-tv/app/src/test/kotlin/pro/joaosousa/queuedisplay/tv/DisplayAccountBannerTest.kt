package pro.joaosousa.queuedisplay.tv

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import dagger.hilt.android.testing.HiltAndroidRule
import dagger.hilt.android.testing.HiltAndroidTest
import dagger.hilt.android.testing.HiltTestApplication
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import pro.joaosousa.queuedisplay.tv.domain.model.Device
import pro.joaosousa.queuedisplay.tv.ui.pairing.PairingTags

/** The approved plan: once a phone pairs the display box, it names the account it was added to for 60 seconds. */
@OptIn(ExperimentalTestApi::class)
@HiltAndroidTest
@RunWith(RobolectricTestRunner::class)
@Config(application = HiltTestApplication::class)
class DisplayAccountBannerTest {

    @get:Rule(order = 0)
    val hiltRule = HiltAndroidRule(this)

    @get:Rule(order = 1)
    val composeRule = createAndroidComposeRule<DisplayActivity>()

    @After
    fun unclaim() {
        FakeDataModule.device.value = null
        FakePairingGateway.reset()
    }

    @Test
    fun aBoxAPhoneJustPairedNamesTheAccount() {
        // What media-api writes at the claim: the org's name, and identifyUntil 60 s after it.
        FakeDataModule.device.value = Device(
            uid = FakeDataModule.UID,
            siteId = "site_lisboa_Wd2e",
            screenId = null,
            name = "TV K7M3QX",
            identifyUntilEpochMillis = System.currentTimeMillis() + 60_000,
            accountName = "Clínica Exemplo",
        )

        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithTag(PairingTags.ACCOUNT_NAME).fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithTag(PairingTags.ACCOUNT_NAME).assertTextEquals("Clínica Exemplo")
    }
}
