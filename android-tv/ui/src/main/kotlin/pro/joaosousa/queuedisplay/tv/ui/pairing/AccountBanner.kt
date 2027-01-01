package pro.joaosousa.queuedisplay.tv.ui.pairing

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import pro.joaosousa.queuedisplay.tv.ui.theme.QueueDisplayTheme

/**
 * Names the account a phone just paired this box into, over the top of whatever the app shows, while
 * [accountName] is set (`AccountNotice`). Its own colours, so it reads the same over the display's dark
 * screens and the operator's light ones. It takes no focus and no keys.
 */
@Composable
fun AccountBanner(accountName: String?, modifier: Modifier = Modifier) {
    if (accountName == null) return
    BoxWithConstraints(modifier = modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        val scale = maxHeight.value / REFERENCE_HEIGHT
        Column(
            modifier = Modifier
                .padding(top = 48f.dp(scale))
                .widthIn(max = maxWidth * 0.8f)
                .background(BannerColor, RoundedCornerShape(28f.dp(scale)))
                .padding(horizontal = 64f.dp(scale), vertical = 32f.dp(scale)),
            verticalArrangement = Arrangement.spacedBy(8f.dp(scale)),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = "This TV was added to",
                color = Color.White.copy(alpha = 0.8f),
                style = MaterialTheme.typography.headlineSmall.copy(fontSize = 40f.sp(scale), lineHeight = 48f.sp(scale)),
            )
            Text(
                text = accountName,
                modifier = Modifier.testTag(PairingTags.ACCOUNT_NAME),
                color = Color.White,
                textAlign = TextAlign.Center,
                // media-api keeps up to 100 characters, which fit in three lines.
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.displaySmall.copy(
                    fontSize = 72f.sp(scale),
                    lineHeight = 84f.sp(scale),
                    fontWeight = FontWeight.Bold,
                ),
            )
        }
    }
}

private val BannerColor = Color(0xFF2A2B2F)

@Preview(device = "id:tv_1080p")
@Composable
private fun AccountBannerPreview() {
    QueueDisplayTheme { AccountBanner("Clínica Exemplo") }
}
