package pro.joaosousa.queuedisplay.tv.ui.pairing

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import kotlin.math.floor
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

/** The QR code's modules, true = dark, without a quiet zone. */
internal object QrModules {
    fun encode(text: String): List<BooleanArray> {
        val hints = mapOf(
            // Level M survives a dirty or glare-struck screen; the quiet zone is drawn by [PairingQr].
            EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,
            EncodeHintType.MARGIN to 0,
        )
        val matrix = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, hints)
        return List(matrix.height) { y -> BooleanArray(matrix.width) { x -> matrix[x, y] } }
    }

    /** Spec's quiet zone: 4 modules on every side. */
    const val QUIET_ZONE = 4
}

/** [text] as a black-on-white QR code with its quiet zone, as large as the square it is given. */
@Composable
fun PairingQr(text: String, modifier: Modifier = Modifier) {
    val modules = remember(text) { QrModules.encode(text) }
    Canvas(modifier = modifier.aspectRatio(1f).testTag(PairingTags.QR)) {
        drawRect(Color.White)
        val count = modules.size + 2 * QrModules.QUIET_ZONE
        // Whole pixels per module keep the edges sharp; the leftover is split into the margin.
        val cell = (size.minDimension / count).toInt().coerceAtLeast(1).toFloat()
        // Floored: a half-pixel origin would anti-alias every module edge into a light grid.
        val origin = floor((size.minDimension - cell * count) / 2f) + cell * QrModules.QUIET_ZONE
        modules.forEachIndexed { y, row ->
            row.forEachIndexed { x, dark ->
                if (dark) drawRect(Color.Black, Offset(origin + x * cell, origin + y * cell), Size(cell, cell))
            }
        }
    }
}

object PairingTags {
    const val QR = "pairing_qr"
    const val CODE = "pairing_code"
    const val INSTRUCTION = "pairing_instruction"
    const val PRESS_OK = "pairing_press_ok"
    const val ACCOUNT_NAME = "pairing_account_name"
}
