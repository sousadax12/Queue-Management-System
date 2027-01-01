package pro.joaosousa.queuedisplay.tv.ui.pairing

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The screen height the pairing screens' sizes are drawn for; they scale from it, so 720p and 1080p look alike. */
internal const val REFERENCE_HEIGHT = 1080f

internal fun Float.dp(scale: Float): Dp = (this * scale).dp
internal fun Float.sp(scale: Float): TextUnit = (this * scale).sp
