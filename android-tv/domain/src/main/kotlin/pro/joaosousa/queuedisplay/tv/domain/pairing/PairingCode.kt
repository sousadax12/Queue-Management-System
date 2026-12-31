package pro.joaosousa.queuedisplay.tv.domain.pairing

import kotlin.random.Random

/**
 * The pairing code and the text of its QR code, mirroring the contract's
 * `admin-portal/packages/contract/src/schemas/pairing-codes.ts` and `pairing-qr.ts`. The portal
 * and the server reject a code outside this alphabet and length, so the two must not drift.
 */
object PairingCode {
    /** No 0, O, 1 or I: a code read off a TV across a room can't be misread. */
    const val ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    const val LENGTH = 6

    private const val PAIR_PATH = "pair"

    /** A uniform random code: 32 symbols, so no modulo bias. */
    fun generate(random: Random): String = buildString(LENGTH) {
        repeat(LENGTH) { append(ALPHABET[random.nextInt(ALPHABET.length)]) }
    }

    fun isValid(code: String): Boolean = code.length == LENGTH && code.all { it in ALPHABET }

    /** `K7M3QX` as `K7M 3QX`, the way the screen shows it. */
    fun grouped(code: String): String {
        require(isValid(code)) { "\"$code\" is not a pairing code" }
        return "${code.substring(0, LENGTH / 2)} ${code.substring(LENGTH / 2)}"
    }

    /**
     * What the QR code holds: `https://<portal>/pair/<CODE>`. [portalUrl] is the portal's origin,
     * with or without a trailing slash. Plain http is accepted only for localhost, as the
     * portal's own parser does.
     */
    fun qrPayload(portalUrl: String, code: String): String {
        require(isValid(code)) { "\"$code\" is not a pairing code" }
        val origin = portalOrigin(portalUrl)
        return "$origin/$PAIR_PATH/$code"
    }

    /** The portal's address as typed into a browser: `qms.example.com`, without the scheme. */
    fun portalHost(portalUrl: String): String = portalOrigin(portalUrl).substringAfter("://")

    private fun portalOrigin(portalUrl: String): String {
        val trimmed = portalUrl.trim().trimEnd('/')
        val scheme = trimmed.substringBefore("://", missingDelimiterValue = "")
        val host = trimmed.substringAfter("://", missingDelimiterValue = "")
        require(host.isNotEmpty() && '/' !in host) { "the portal address must be an origin, got \"$portalUrl\"" }
        val hostName = host.substringBefore(':')
        val local = scheme == "http" && (hostName == "localhost" || hostName == "127.0.0.1")
        require(scheme == "https" || local) { "the portal address must be https, got \"$portalUrl\"" }
        return "$scheme://$host"
    }
}
