package pro.joaosousa.queuedisplay.tv.domain.pairing

import kotlin.random.Random
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** The format is the contract's (`pairing-codes.ts`, `pairing-qr.ts`): 6 characters of 23456789ABCDEFGHJKLMNPQRSTUVWXYZ. */
class PairingCodeTest {

    @Test
    fun generatedCodesAreSixCharactersFromTheContractAlphabet() {
        val random = Random(7)
        repeat(500) {
            val code = PairingCode.generate(random)
            assertEquals(6, code.length)
            assertTrue(code.all { it in "23456789ABCDEFGHJKLMNPQRSTUVWXYZ" }, code)
        }
    }

    @Test
    fun theAlphabetLeavesOutTheLookAlikes() {
        assertEquals(32, PairingCode.ALPHABET.length)
        assertTrue("0O1I".none { it in PairingCode.ALPHABET })
    }

    @Test
    fun isValidRejectsOtherLengthsAndCharacters() {
        assertTrue(PairingCode.isValid("K7M3QX"))
        assertFalse(PairingCode.isValid("K7M3Q"))
        assertFalse(PairingCode.isValid("K7M3QXX"))
        assertFalse(PairingCode.isValid("K7M3Q0"))
        assertFalse(PairingCode.isValid("k7m3qx"))
    }

    @Test
    fun groupedSplitsThreeAndThree() {
        assertEquals("K7M 3QX", PairingCode.grouped("K7M3QX"))
    }

    @Test
    fun qrPayloadIsThePortalPairLinkWithTheCode() {
        assertEquals("https://qms.sousadax.cloud/pair/K7M3QX", PairingCode.qrPayload("https://qms.sousadax.cloud", "K7M3QX"))
        assertEquals("https://qms.sousadax.cloud/pair/K7M3QX", PairingCode.qrPayload("https://qms.sousadax.cloud/", "K7M3QX"))
    }

    @Test
    fun qrPayloadAllowsPlainHttpOnlyForLocalhost() {
        assertEquals("http://localhost:5173/pair/K7M3QX", PairingCode.qrPayload("http://localhost:5173", "K7M3QX"))
        assertThrows(IllegalArgumentException::class.java) { PairingCode.qrPayload("http://qms.sousadax.cloud", "K7M3QX") }
    }

    @Test
    fun qrPayloadRejectsAnEmptyPortalAndABadCode() {
        assertThrows(IllegalArgumentException::class.java) { PairingCode.qrPayload("", "K7M3QX") }
        assertThrows(IllegalArgumentException::class.java) { PairingCode.qrPayload("https://qms.sousadax.cloud", "K7M3Q0") }
    }

    @Test
    fun portalHostDropsTheSchemeAndSlash() {
        assertEquals("qms.sousadax.cloud", PairingCode.portalHost("https://qms.sousadax.cloud/"))
    }
}
