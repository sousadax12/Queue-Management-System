package pro.joaosousa.queuedisplay.operator.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import pro.joaosousa.queuedisplay.operator.R
import pro.joaosousa.queuedisplay.operator.update.UpdateState

/**
 * Shown instead of the app while the self-updater downloads and installs a new release: the
 * version, a spinner and what is happening. There is nothing to press; the remote does nothing here.
 */
@Composable
fun UpdateScreen(state: UpdateState) {
    val (versionName, status) = when (state) {
        UpdateState.Idle -> return
        is UpdateState.Downloading -> state.versionName to stringResource(R.string.update_downloading, state.percent)
        is UpdateState.Installing -> state.versionName to stringResource(R.string.update_installing)
    }
    Surface(modifier = Modifier.fillMaxSize().testTag(TestTags.UPDATE), shape = RectangleShape) {
        Column(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spinner()
            Spacer(Modifier.height(24.dp))
            Text(
                text = stringResource(R.string.update_title, versionName),
                style = FlutterText.HeadlineSmall,
                color = FlutterColors.OnSurface,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = status,
                style = FlutterText.BodyLarge,
                color = FlutterColors.OnSurfaceVariant,
                textAlign = TextAlign.Center,
            )
        }
    }
}
