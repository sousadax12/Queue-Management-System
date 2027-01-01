package pro.joaosousa.queuedisplay.tv.domain.pairing

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import pro.joaosousa.queuedisplay.tv.domain.model.Device

/**
 * The approved plan: after pairing, the TV names its account for 60 seconds, while `identifyUntil`
 * (a server time) is in the future. On the test scheduler's clock.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class AccountNoticeTest {

    private val second = 1_000L

    /** The server's clock when the test scheduler reads 0. */
    private val serverAtZero = 1_767_225_600_000L

    private fun claimed(accountName: String?, identifyUntil: Long?) = Device(
        uid = "tvLisboa01uidBBBBBBBBBBBBB",
        siteId = "site_lisboa_Wd2e",
        screenId = null,
        name = "Receção TV",
        identifyUntilEpochMillis = identifyUntil,
        accountName = accountName,
    )

    /** Not a StateFlow: the apps' device flows can repeat a device, and the notice must cope. */
    private class Harness(val scope: TestScope, serverOffset: Long, first: Device?) {
        private val device = MutableSharedFlow<Device?>(replay = 1)
        val shown = mutableListOf<String?>()

        init {
            emit(first)
            AccountNotice.of(device) { scope.currentTime + serverOffset }
                .onEach { shown += it }
                .launchIn(scope.backgroundScope)
            scope.runCurrent()
        }

        fun emit(d: Device?) {
            device.tryEmit(d)
            scope.runCurrent()
        }

        val now get() = shown.last()
    }

    private fun TestScope.advance(millis: Long) {
        advanceTimeBy(millis)
        runCurrent()
    }

    @Test
    fun namesTheAccountUntilIdentifyUntilThenNothing() = runTest {
        val h = Harness(this, serverAtZero, claimed("Clínica Exemplo", serverAtZero + 60 * second))

        assertEquals("Clínica Exemplo", h.now)
        advance(60 * second - 1)
        assertEquals("Clínica Exemplo", h.now)
        advance(1)
        assertNull(h.now)
        assertEquals(listOf("Clínica Exemplo", null), h.shown)
    }

    @Test
    fun anIdentifyUntilAlreadyPastShowsNothing() = runTest {
        val h = Harness(this, serverAtZero, claimed("Clínica Exemplo", serverAtZero - second))

        assertEquals(listOf(null), h.shown)
    }

    @Test
    fun aBoxWhoseClockIsAnHourBehindStillShowsItForSixtySecondsOnly() = runTest {
        // identifyUntil reads an hour ahead of the clock the box has.
        val h = Harness(this, serverAtZero, claimed("Clínica Exemplo", serverAtZero + 60 * 60 * second))

        advance(60 * second - 1)
        assertEquals("Clínica Exemplo", h.now)
        advance(1)
        assertNull(h.now)
    }

    @Test
    fun theSameDeviceAgainDoesNotRestartTheSixtySeconds() = runTest {
        // The display app's claimed state comes again with the same device on every queue number change.
        // identifyUntil reads an hour ahead of the box's clock, so only the 60-second cap ends the banner.
        val device = claimed("Clínica Exemplo", serverAtZero + 60 * 60 * second)
        val h = Harness(this, serverAtZero, device)

        advance(30 * second)
        h.emit(device.copy())
        advance(30 * second)

        assertNull(h.now)
    }

    @Test
    fun nothingToNameShowsNothing() = runTest {
        val h = Harness(this, serverAtZero, claimed(accountName = null, identifyUntil = serverAtZero + 60 * second))
        h.emit(claimed("Clínica Exemplo", identifyUntil = null))
        h.emit(null)

        assertEquals(listOf(null), h.shown)
    }

    @Test
    fun unpairingEndsTheBannerAtOnce() = runTest {
        val h = Harness(this, serverAtZero, claimed("Clínica Exemplo", serverAtZero + 60 * second))

        advance(10 * second)
        h.emit(claimed(accountName = null, identifyUntil = null).copy(siteId = null))

        assertNull(h.now)
    }
}
