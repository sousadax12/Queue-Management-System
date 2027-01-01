package pro.joaosousa.queuedisplay.tv.data.pairing

import java.io.IOException
import kotlin.random.Random
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import pro.joaosousa.queuedisplay.tv.domain.model.Device
import pro.joaosousa.queuedisplay.tv.domain.model.DeviceInfo
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingCode
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState
import pro.joaosousa.queuedisplay.tv.domain.repository.DeviceRepository

/**
 * The pairing rules of the TV design (M7, C4) and the task's spec: collision on PERMISSION_DENIED, five
 * tries then a minute's back-off, a new code every 14 minutes, stop after 2 hours, leave the screen when
 * `devices/{uid}` gains a site. All on the test scheduler's clock.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class PairingSessionTest {

    private val minute = 60_000L

    /** advanceTimeBy stops short of work due exactly at the new time; the tests assert on that instant. */
    private fun TestScope.advance(millis: Long) {
        advanceTimeBy(millis)
        runCurrent()
    }

    private class FakeDevices : DeviceRepository {
        var registered = 0
        override suspend fun signIn() = "uid-1"
        override suspend fun registerIfMissing(uid: String, info: DeviceInfo, freeBytes: Long) {
            registered++
        }
        override fun device(uid: String): Flow<Device?> = error("pairing reads the claim, not the device")
    }

    private class FakeGateway(private val clockMillis: () -> Long) : PairingGateway {
        /** The server's clock when the box's monotonic clock reads 0: hours away from any wall clock. */
        val serverAtElapsedZero = 1_700_000_000_000L
        data class Create(val code: String, val expiresAtMillis: Long, val atElapsed: Long)

        val creates = mutableListOf<Create>()
        val deletes = mutableListOf<String>()
        val claim = MutableStateFlow<BoxClaim?>(null)

        /** The next create's outcome: null succeeds. Empty = succeed. */
        val outcomes = ArrayDeque<Outcome>()
        var deleteFails = false

        sealed interface Outcome {
            data object Denied : Outcome
            data object Offline : Outcome
            data object Hangs : Outcome
        }

        override suspend fun stampServerTime(uid: String) = serverAtElapsedZero + clockMillis()

        override suspend fun create(uid: String, code: String, expiresAtMillis: Long) {
            creates += Create(code, expiresAtMillis, clockMillis())
            when (outcomes.removeFirstOrNull()) {
                null -> Unit
                Outcome.Denied -> throw PairingCodeDeniedException(code)
                Outcome.Offline -> throw IOException("offline")
                Outcome.Hangs -> awaitCancellation()
            }
        }

        override suspend fun delete(code: String) {
            deletes += code
            if (deleteFails) throw PairingCodeDeniedException(code)
        }

        override fun claim(uid: String): Flow<BoxClaim?> = claim
    }

    private class Harness(val scope: TestScope, vararg outcomes: FakeGateway.Outcome) {
        val gateway = FakeGateway { scope.currentTime }.also { it.outcomes += outcomes }
        val devices = FakeDevices()
        val renew = MutableSharedFlow<Unit>()
        val states = mutableListOf<PairingState>()
        private val clock = object : PairingClock {
            override fun elapsedMillis() = scope.currentTime
        }
        val serverClock = ServerClock(clock)

        private val info = DeviceInfo("TV", 34, "0.1.0 (1)", 1, decoders = emptyList(), maxDisplay = "1920x1080")

        init {
            PairingSession(devices, gateway, clock, Random(42), serverClock)
                .run(info, { 1_000L }, renew)
                .onEach { states += it }
                .launchIn(scope.backgroundScope)
            scope.runCurrent()
        }

        val codes get() = states.filterIsInstance<PairingState.ShowingCode>().map { it.code }
    }

    private val denied = FakeGateway.Outcome.Denied

    @Test
    fun showsACodeThatTheServerAcceptedWithTheServerClockPlusAnHour() = runTest {
        val h = Harness(this)

        assertEquals(PairingState.Starting, h.states.first())
        assertEquals(1, h.devices.registered)
        val created = h.gateway.creates.single()
        assertEquals(listOf(created.code), h.codes)
        assertTrue(PairingCode.isValid(created.code))
        // The server's clock when the box's clock reads 0, plus 1 h: not the box's wall clock.
        assertEquals(1_700_000_000_000L + 60 * minute, created.expiresAtMillis)
    }

    // The account banner after pairing compares identifyUntil, a server time, with this clock.
    @Test
    fun teachesTheServerClockWhatItLearned() = runTest {
        val h = Harness(this)

        advance(5 * minute)

        assertEquals(1_700_000_000_000L + 5 * minute, h.serverClock.nowMillis())
    }

    @Test
    fun rotatesEveryFourteenMinutes() = runTest {
        val h = Harness(this)

        advance(14 * minute - 1)
        assertEquals(1, h.codes.size)

        advance(1)
        assertEquals(2, h.codes.size)
        assertEquals(14 * minute, h.gateway.creates[1].atElapsed)
        advance(14 * minute)
        assertEquals(3, h.codes.size)
        assertEquals(h.gateway.creates.map { it.code }, h.codes)
    }

    @Test
    fun aDeniedCreateIsACollisionAndAnotherCodeIsTriedAtOnce() = runTest {
        val h = Harness(this, denied, denied)

        assertEquals(3, h.gateway.creates.size)
        assertEquals(3, h.gateway.creates.map { it.code }.toSet().size)
        assertEquals(listOf(h.gateway.creates[2].code), h.codes)
        assertTrue(h.gateway.creates.all { it.atElapsed == 0L })
    }

    @Test
    fun fiveDenialsInARowBackOffForAMinuteThenStartAgain() = runTest {
        val h = Harness(this, denied, denied, denied, denied, denied)

        assertEquals(5, h.gateway.creates.size)
        assertEquals(PairingState.Retrying(minute), h.states.last())
        assertTrue(h.codes.isEmpty())

        advance(minute - 1)
        assertEquals(5, h.gateway.creates.size)

        advance(1)
        assertEquals(6, h.gateway.creates.size)
        assertEquals(minute, h.gateway.creates[5].atElapsed)
        assertEquals(listOf(h.gateway.creates[5].code), h.codes)
    }

    @Test
    fun aCreateThatFailsOtherwiseWaitsOutTheBackOffWithoutBurningTries() = runTest {
        val h = Harness(this, FakeGateway.Outcome.Offline)

        assertEquals(1, h.gateway.creates.size)
        assertEquals(PairingState.Retrying(minute), h.states.last())

        advance(minute)
        assertEquals(2, h.gateway.creates.size)
        assertEquals(1, h.codes.size)
    }

    @Test
    fun aCreateThatNeverAnswersTimesOutAndBacksOff() = runTest {
        val h = Harness(this, FakeGateway.Outcome.Hangs)

        advance(PairingSession.CREATE_TIMEOUT_MILLIS)
        assertEquals(PairingState.Retrying(minute), h.states.last())

        advance(minute)
        assertEquals(2, h.gateway.creates.size)
        assertEquals(1, h.codes.size)
    }

    @Test
    fun stopsAfterTwoHoursUnpairedAndShowsPressOk() = runTest {
        val h = Harness(this)

        advance(120 * minute - 1)
        // 0, 14, ..., 112: nine codes, the last one still on screen.
        assertEquals(9, h.codes.size)
        assertEquals(PairingState.ShowingCode(h.codes.last()), h.states.last())

        advance(1)
        assertEquals(PairingState.Stalled, h.states.last())
        advance(10 * 60 * minute)
        assertEquals(9, h.gateway.creates.size)
    }

    @Test
    fun okAfterStallingStartsAFreshWindowWithANewCode() = runTest {
        val h = Harness(this)
        advance(130 * minute)
        assertEquals(PairingState.Stalled, h.states.last())

        h.renew.emit(Unit)
        runCurrent()

        assertEquals(10, h.gateway.creates.size)
        assertEquals(130 * minute, h.gateway.creates.last().atElapsed)
        assertEquals(PairingState.ShowingCode(h.gateway.creates.last().code), h.states.last())
        // The new window runs the full two hours from the press.
        advance(120 * minute - 1)
        assertTrue(h.states.last() is PairingState.ShowingCode)
        advance(1)
        assertEquals(PairingState.Stalled, h.states.last())
    }

    @Test
    fun leavesAtOnceWhenTheDeviceGainsASiteAndDeletesItsCode() = runTest {
        val h = Harness(this)
        advance(20 * minute)
        val creates = h.gateway.creates.size

        h.gateway.claim.value = BoxClaim(orgId = "org_a", siteId = "site_a")
        runCurrent()

        assertEquals(PairingState.Paired("uid-1", "org_a", "site_a"), h.states.last())
        assertEquals(listOf(h.gateway.creates.last().code), h.gateway.deletes)
        advance(60 * minute)
        assertEquals(creates, h.gateway.creates.size)
    }

    @Test
    fun aDeniedDeleteAfterThePhoneClaimedTheCodeCountsAsDone() = runTest {
        val h = Harness(this)
        h.gateway.deleteFails = true

        h.gateway.claim.value = BoxClaim(orgId = null, siteId = "site_a")
        runCurrent()

        assertEquals(PairingState.Paired("uid-1", null, "site_a"), h.states.last())
    }

    @Test
    fun aBoxAlreadyClaimedAtStartPairsWithoutWaiting() = runTest {
        val gateway = FakeGateway { currentTime }
        gateway.claim.value = BoxClaim("org_a", "site_a")
        val states = mutableListOf<PairingState>()
        val clock = object : PairingClock {
            override fun elapsedMillis() = currentTime
        }
        val info = DeviceInfo("TV", 34, "0.1.0 (1)", 1, decoders = emptyList(), maxDisplay = "1920x1080")
        PairingSession(FakeDevices(), gateway, clock, Random(1), ServerClock(clock))
            .run(info, { 0L }, MutableSharedFlow())
            .onEach { states += it }
            .launchIn(backgroundScope)
        runCurrent()

        assertEquals(PairingState.Paired("uid-1", "org_a", "site_a"), states.last())
    }
}
