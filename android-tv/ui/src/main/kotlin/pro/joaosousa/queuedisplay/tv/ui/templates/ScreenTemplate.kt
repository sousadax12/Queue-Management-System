package pro.joaosousa.queuedisplay.tv.ui.templates

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import pro.joaosousa.queuedisplay.tv.ui.zones.video.LegacyVideoZone
import pro.joaosousa.queuedisplay.tv.domain.model.Queue
import pro.joaosousa.queuedisplay.tv.domain.model.QueuesZone
import pro.joaosousa.queuedisplay.tv.domain.model.Screen
import pro.joaosousa.queuedisplay.tv.domain.model.TemplateId

/**
 * What a template draws: the site's queues, and the screen's queue settings and safe area.
 * [video] plays a queue's own link in a video layout's one video area; goldens swap in a placeholder.
 */
class TemplateContent(
    val queues: List<Queue>,
    val zone: QueuesZone,
    val safeAreaPercent: Int,
    val video: @Composable (Queue, Modifier) -> Unit = { queue, modifier ->
        LegacyVideoZone(queue.videoUrl, queue.videoVolume, modifier)
    },
) {
    companion object {
        /** A box with no screen of its own, or none found, shows every queue with no inset. */
        fun of(screen: Screen?, queues: List<Queue>) = TemplateContent(
            queues = queues,
            zone = screen?.zones?.queues ?: QueuesZone.DEFAULT,
            safeAreaPercent = screen?.safeAreaPercent ?: 0,
        )
    }
}

/** One way to arrange a screen. [id] is also its `id` in `android-tv/contract/templates.json`. */
class ScreenTemplate(
    val id: TemplateId,
    val content: @Composable (TemplateContent, Modifier) -> Unit,
)

/**
 * The templates this app draws. `android-tv/contract/templates.json` lists exactly these ids
 * (ScreenTemplatesTest), so the portal offers a layout only to a box that draws it.
 */
object ScreenTemplates {
    val drawn: List<ScreenTemplate> = listOf(
        ScreenTemplate(TemplateId.QUEUES_ONLY) { c, m -> QueueGrid(c, m) },
        ScreenTemplate(TemplateId.QUEUES_BOARD) { c, m -> QueueBoard(c, m) },
        ScreenTemplate(TemplateId.FEATURED_SIDE) { c, m -> FeaturedBeside(c, m) },
        ScreenTemplate(TemplateId.FEATURED_TOP) { c, m -> FeaturedAbove(c, m) },
        ScreenTemplate(TemplateId.SINGLE_QUEUE) { c, m -> SingleQueue(c, m) },
        ScreenTemplate(TemplateId.QUEUES_VIDEO) { c, m -> QueuesBesideVideo(c, m) },
        ScreenTemplate(TemplateId.FEATURED_VIDEO) { c, m -> FeaturedBesideVideo(c, m) },
        ScreenTemplate(TemplateId.VIDEO_STRIP) { c, m -> VideoAboveStrip(c, m) },
    )

    /** The template for [id], or the one for [TemplateId.FALLBACK] when this app does not draw it (the media templates). */
    fun forId(id: TemplateId): ScreenTemplate =
        drawn.firstOrNull { it.id == id } ?: drawn.first { it.id == TemplateId.FALLBACK }
}
