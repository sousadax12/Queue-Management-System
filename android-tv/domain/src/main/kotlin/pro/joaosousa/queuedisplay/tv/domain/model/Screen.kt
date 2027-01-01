package pro.joaosousa.queuedisplay.tv.domain.model

/** `sites/{siteId}/screens/{screenId}`: a logical slot that one or more boxes show. */
data class Screen(
    val id: String,
    val siteId: String,
    val name: String,
    /** The template to render; [TemplateId.FALLBACK] when [templateFallback] is set. */
    val template: TemplateId,
    /** Set when the configured template was missing or unknown (TV invariant 5). */
    val templateFallback: TemplateFallback?,
    val zones: ScreenZones,
    val maxVideoHeight: Int,
    /** 0..25: percentage inset on every edge for overscanning TVs. */
    val safeAreaPercent: Int,
)

/** Zone settings. A null zone was not configured; the template decides what that means. */
data class ScreenZones(
    val queues: QueuesZone? = null,
    val media: MediaZone? = null,
    val ticker: TickerZone? = null,
    val clock: ClockZone? = null,
)

data class QueuesZone(
    /**
     * Queues of the same site to show; the layouts draw them by name, whatever the list's order. **Null means every queue of the site**,
     * ordered by name (TV invariant 7). It is never replaced by an empty list.
     */
    val queueIds: List<String>?,
    val chime: Boolean,
    /**
     * The spotlight queue of the featured layouts and `single_queue`. Null, or a queue that is
     * gone, means the first queue by name.
     */
    val featuredQueueId: String? = null,
) {
    /** The queues this zone shows, picked from all of the site's [queues]. */
    fun select(queues: List<Queue>): List<Queue> {
        val ids = queueIds ?: return queues.sortedWith(Queue.BY_NAME)
        val byId = queues.associateBy { it.id }
        return ids.mapNotNull { byId[it] }
    }

    /** What the layouts draw: this zone's queues by name. */
    fun ordered(queues: List<Queue>): List<Queue> = select(queues).sortedWith(Queue.BY_NAME)

    /** [ordered] with the spotlight queue taken out of the rest. */
    fun arrange(queues: List<Queue>): QueueArrangement {
        val sorted = ordered(queues)
        val spotlight = sorted.firstOrNull { it.id == featuredQueueId } ?: sorted.firstOrNull()
        return QueueArrangement(spotlight, sorted.filter { it !== spotlight })
    }

    /**
     * The queue whose `videoURL` a video layout plays: the spotlight queue, null only when there are
     * no queues. A queue with no link still counts; the layout shows its number instead.
     */
    fun videoQueue(queues: List<Queue>): Queue? = arrange(queues).spotlight

    companion object {
        /** A screen that configures no queues zone shows every queue, like an omitted `queueIds`. */
        val DEFAULT = QueuesZone(queueIds = null, chime = ScreenDefaults.QUEUES_CHIME)
    }
}

/** The spotlight queue (null only when there are no queues) and the queues beside or below it. */
data class QueueArrangement(val spotlight: Queue?, val others: List<Queue>)

/** The [pageSize]-queue pages a layout turns through: always at least one, empty when there is nothing to show. */
fun <T> List<T>.pages(pageSize: Int): List<List<T>> = if (isEmpty()) listOf(emptyList()) else chunked(pageSize)

data class MediaZone(
    /** Null = nothing to play. */
    val playlistId: String?,
    /** 0..1 gain. */
    val volume: Double,
)

data class TickerZone(val enabled: Boolean)

data class ClockZone(
    /** A date-time pattern, e.g. `HH:mm`. */
    val pattern: String,
    val showDate: Boolean,
)

/** Values used when a screen field is missing or has the wrong type. */
object ScreenDefaults {
    const val NAME = ""
    const val MAX_VIDEO_HEIGHT = 1080
    const val SAFE_AREA_PERCENT = 0
    const val MAX_SAFE_AREA_PERCENT = 25
    const val QUEUES_CHIME = true
    /** Muted, like a new queue's `videoVolume` (contract `QUEUE_DEFAULTS`). */
    const val MEDIA_VOLUME = 0.0
    const val TICKER_ENABLED = true
    const val CLOCK_PATTERN = "HH:mm"
    const val CLOCK_SHOW_DATE = false
}
