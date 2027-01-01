package pro.joaosousa.queuedisplay.tv.ui.pairing

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.focusable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingCode
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme

/**
 * What an unclaimed display box shows (TV design M7): the QR code of `https://<portal>/pair/<CODE>`
 * beside the code split 3+3, and where to type it. [onRenew] runs on OK once the box has stopped
 * rotating codes ([PairingState.Stalled]). Sizes follow the screen's height, so 1280x720 and
 * 1920x1080 are the same picture.
 */
@Composable
fun PairingScreen(
    state: PairingState,
    portalUrl: String,
    onRenew: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(state == PairingState.Stalled) {
        if (state == PairingState.Stalled) focus.requestFocus()
    }
    Surface(
        modifier = modifier
            .fillMaxSize()
            .focusRequester(focus)
            .focusable()
            .onKeyEvent { event ->
                val ok = event.key in OK_KEYS
                if (state == PairingState.Stalled && ok && event.type == KeyEventType.KeyUp) onRenew()
                state == PairingState.Stalled && ok
            },
    ) {
        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val scale = maxHeight.value / REFERENCE_HEIGHT
            val host = PairingCode.portalHost(portalUrl)
            when (state) {
                is PairingState.ShowingCode -> CodeAndQr(state.code, portalUrl, host, scale)
                PairingState.Stalled -> Message("Press OK for a new pairing code", scale, PairingTags.PRESS_OK)
                is PairingState.Retrying -> Message(
                    "Can't get a pairing code. Trying again in ${state.retryInMillis / 1000} s.",
                    scale,
                )
                is PairingState.Paired -> Message("Paired. Setting up this TV…", scale)
                PairingState.Starting -> Message("Getting a pairing code…", scale)
            }
        }
    }
}

private val OK_KEYS = setOf(Key.DirectionCenter, Key.Enter, Key.NumPadEnter)

/** The height the sizes below are drawn for; they scale from it. */
private const val REFERENCE_HEIGHT = 1080f

private fun Float.dp(scale: Float): Dp = (this * scale).dp
private fun Float.sp(scale: Float): TextUnit = (this * scale).sp

@Composable
private fun CodeAndQr(code: String, portalUrl: String, host: String, scale: Float) {
    Row(
        modifier = Modifier.fillMaxSize(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        PairingQr(PairingCode.qrPayload(portalUrl, code), Modifier.size(560f.dp(scale)))
        Spacer(Modifier.width(100f.dp(scale)))
        Column(modifier = Modifier.width(760f.dp(scale))) {
            Text(
                text = PairingCode.grouped(code),
                modifier = Modifier.testTag(PairingTags.CODE),
                softWrap = false,
                style = MaterialTheme.typography.displayLarge.copy(
                    fontSize = 132f.sp(scale),
                    lineHeight = 148f.sp(scale),
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 4f.sp(scale),
                ),
            )
            Spacer(Modifier.height(32f.dp(scale)))
            Text(
                text = "Scan with your phone, or type this code at $host",
                modifier = Modifier.testTag(PairingTags.INSTRUCTION),
                style = MaterialTheme.typography.headlineMedium.copy(
                    fontSize = 44f.sp(scale),
                    lineHeight = 56f.sp(scale),
                ),
            )
        }
    }
}

@Composable
private fun Message(text: String, scale: Float, tag: String? = null) {
    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = text,
            modifier = if (tag != null) Modifier.testTag(tag) else Modifier,
            textAlign = TextAlign.Center,
            style = MaterialTheme.typography.displaySmall.copy(fontSize = 64f.sp(scale), lineHeight = 80f.sp(scale)),
        )
    }
}

@Preview(device = "id:tv_1080p")
@Composable
private fun PairingScreenPreview() {
    QueueDisplayTheme {
        PairingScreen(PairingState.ShowingCode("K7M3QX"), "https://qms.sousadax.cloud", onRenew = {})
    }
}
