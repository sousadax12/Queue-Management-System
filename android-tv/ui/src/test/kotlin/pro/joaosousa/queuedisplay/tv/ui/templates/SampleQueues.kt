package pro.joaosousa.queuedisplay.tv.ui.templates

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.sp
import pro.joaosousa.queuedisplay.tv.domain.model.Queue

/** Queues of a clinic, named so that their order by name is the order listed. */
internal object SampleQueues {
    private val names = listOf(
        "Atendimento geral", "Análises", "Balcão A", "Balcão B", "Cardiologia", "Cirurgia", "Consultas",
        "Dermatologia", "Enfermagem", "Farmácia", "Fisioterapia", "Informações", "Laboratório",
        "Maternidade", "Oftalmologia", "Ortopedia", "Pagamentos", "Pediatria", "Prioritário", "Radiologia",
        "Receção", "Tesouraria", "Urgência", "Vacinação", "Cuidados continuados",
    ).sortedWith(compareBy { it })

    // user, hospital, stethoscope, syringe, tooth, eye, heart-pulse, envelope, credit-card, circle-info
    private val icons = listOf(0xf007, 0xf0f8, 0xf0f1, 0xf48e, 0xf5c9, 0xf06e, 0xf21e, 0xf0e0, 0xf09d, 0xf05a)
    private val colours = listOf(
        0xff2d5b9fL to 0xffffffffL,
        0xff2e7d32L to 0xffffffffL,
        0xffc62828L to 0xffffffffL,
        0xffffb300L to 0xff000000L,
        0xff6a1b9aL to 0xffffffffL,
        0xff00838fL to 0xffffffffL,
    )

    /** The first [count] sample queues, 1 to 25, in name order. */
    fun take(count: Int): List<Queue> = names.take(count).mapIndexed { i, name ->
        Queue(
            id = "q_%02d".format(i), siteId = "site_lisboa_Wd2e", name = name, number = (i * 7 + 5) % 100,
            icon = icons[i % icons.size], backgroundColor = colours[i % colours.size].first,
            foregroundColor = colours[i % colours.size].second, videoUrl = "", videoVolume = 0.0,
            soundVolume = 1.0, velocity = 60.0,
        )
    }

    /** [count] queues named "Fila 01", "Fila 02", ... for tests that count or page. */
    fun numbered(count: Int): List<Queue> = take(1).single().let { base ->
        (1..count).map { base.copy(id = "n_%02d".format(it), name = "Fila %02d".format(it), number = it) }
    }
}

/** A link the layouts treat as playable; it is never fetched, because tests draw [VideoPlaceholder] instead. */
internal const val SAMPLE_VIDEO_URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"

/** Gives every queue [SAMPLE_VIDEO_URL] except those whose id is in [without]. */
internal fun List<Queue>.withVideo(without: Set<String> = emptySet()): List<Queue> =
    map { if (it.id in without) it else it.copy(videoUrl = SAMPLE_VIDEO_URL) }

/**
 * Stands in for the video player in layout tests and goldens: a 16:9 grey picture centred on black,
 * as both players fit their video, naming the queue whose video would play.
 */
internal val VideoPlaceholder: @Composable (Queue, Modifier) -> Unit = { queue, modifier ->
    Box(modifier.background(Color.Black), Alignment.Center) {
        Box(Modifier.aspectRatio(16f / 9f).background(Color(0xFF3A3A3A)), Alignment.Center) {
            BasicText("Video of ${queue.name}", style = TextStyle(color = Color.White, fontSize = 28.sp))
        }
    }
}
