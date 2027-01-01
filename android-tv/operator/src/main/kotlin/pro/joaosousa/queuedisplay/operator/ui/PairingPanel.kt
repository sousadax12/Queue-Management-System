package pro.joaosousa.queuedisplay.operator.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Text
import pro.joaosousa.queuedisplay.operator.R
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingCode
import pro.joaosousa.queuedisplay.tv.domain.pairing.PairingState
import pro.joaosousa.queuedisplay.tv.ui.pairing.PairingQr

/** The login screen's other way in: the QR code and code that pair this box from a phone. */
@Composable
internal fun PairingPanel(
    state: PairingState,
    portalUrl: String,
    onRenew: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val renewFocus = remember { FocusRequester() }
    // Nobody is at the form after 2 h unpaired, and the remote has no path from the form to this button.
    LaunchedEffect(state == PairingState.Stalled) {
        if (state == PairingState.Stalled) renewFocus.requestFocus()
    }
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = stringResource(R.string.pairing_heading),
            style = FlutterText.TitleLarge,
            color = FlutterColors.OnSurface,
        )
        Spacer(Modifier.height(12.dp))
        when (state) {
            is PairingState.ShowingCode -> {
                PairingQr(PairingCode.qrPayload(portalUrl, state.code), Modifier.size(180.dp))
                Spacer(Modifier.height(12.dp))
                Text(
                    text = PairingCode.grouped(state.code),
                    modifier = Modifier.testTag(TestTags.PAIRING_CODE),
                    style = FlutterText.BodyLarge.copy(
                        fontSize = 32.sp,
                        lineHeight = 40.sp,
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                    ),
                    color = FlutterColors.OnSurface,
                )
                Spacer(Modifier.height(8.dp))
                Caption(stringResource(R.string.pairing_instruction, PairingCode.portalHost(portalUrl)))
            }
            PairingState.Starting -> Caption(stringResource(R.string.pairing_starting))
            is PairingState.Retrying -> Caption(stringResource(R.string.pairing_retrying, state.retryInMillis / 1000))
            PairingState.Stalled -> {
                Caption(stringResource(R.string.pairing_stalled))
                Spacer(Modifier.height(12.dp))
                FlutterButton(
                    text = stringResource(R.string.pairing_renew),
                    onClick = onRenew,
                    modifier = Modifier.focusRequester(renewFocus).testTag(TestTags.PAIRING_RENEW),
                )
            }
            is PairingState.Paired -> Caption(stringResource(R.string.pairing_paired))
        }
    }
}

@Composable
private fun Caption(text: String) {
    Text(text = text, style = FlutterText.BodyMedium, color = FlutterColors.OnSurfaceVariant, textAlign = TextAlign.Center)
}
