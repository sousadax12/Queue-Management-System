package pro.joaosousa.queuedisplay.tv.ui.templates

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Text
import kotlin.math.ceil
import kotlin.math.min
import kotlinx.coroutines.delay
import pro.joaosousa.queuedisplay.tv.domain.model.Queue
import pro.joaosousa.queuedisplay.tv.domain.model.pages
import pro.joaosousa.queuedisplay.tv.ui.zones.QueueIcon
import pro.joaosousa.queuedisplay.tv.ui.zones.QueueTile
import pro.joaosousa.queuedisplay.tv.ui.zones.WholeWordsAutoSize
import pro.joaosousa.queuedisplay.tv.ui.zones.ZoneTags
import pro.joaosousa.queuedisplay.tv.ui.zones.video.LegacyVideo
import pro.joaosousa.queuedisplay.tv.ui.zones.video.classifyLegacyVideoUrl

/** How long a page of queues stays before the next one turns in. */
internal const val PAGE_MILLIS = 10_000L

internal const val GRID_PAGE_SIZE = 24
internal const val BOARD_PAGE_SIZE = 24
internal const val BESIDE_PAGE_SIZE = 8
internal const val ABOVE_PAGE_SIZE = 6
internal const val COLUMN_PAGE_SIZE = 12
internal const val STRIP_PAGE_SIZE = 6

/** Up to this many queues the board is one column; past it, two. */
private const val BOARD_SINGLE_COLUMN_MAX = 6

/** The share of the width (beside) or height (above) the spotlight queue takes. */
private const val SPOTLIGHT_SHARE = 0.64f

/** The share of the width the queue column takes beside the video, and the tile on `featured_video`. */
private const val COLUMN_SHARE = 0.25f
private const val FEATURED_VIDEO_TILE_SHARE = 0.36f

/** The share of the height the video takes above the strip of `video_strip`. */
private const val VIDEO_STRIP_VIDEO_SHARE = 0.78f

// The size a QueueTile has at scale 1, in dp, with a name that wraps to two lines: a tile is scaled to
// fit its cell from it, so a wrapped name never pushes the number out of the tile.
private const val TILE_WIDTH = 280f
private const val TILE_HEIGHT = 240f

/** Every queue as an equal tile, 24 to a page. */
@Composable
internal fun QueueGrid(content: TemplateContent, modifier: Modifier = Modifier) {
    val queues = content.zone.ordered(content.queues)
    Stage(content, modifier, queues.isEmpty()) { width, height, gap ->
        val shape = gridShape(min(queues.size, GRID_PAGE_SIZE))
        Paged(queues, GRID_PAGE_SIZE) { page ->
            Column(Modifier.fillMaxSize(), Arrangement.spacedBy(gap, Alignment.CenterVertically)) {
                val cellWidth = (width - gap * (shape.columns - 1)) / shape.columns
                val cellHeight = (height - gap * (shape.rows - 1)) / shape.rows
                page.chunked(shape.columns).forEach { rowOfQueues ->
                    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(gap, Alignment.CenterHorizontally)) {
                        rowOfQueues.forEach { Tile(it, cellWidth, cellHeight) }
                    }
                }
            }
        }
    }
}

/** One row per queue with its number on the right; two columns past six queues, 24 to a page. */
@Composable
internal fun QueueBoard(content: TemplateContent, modifier: Modifier = Modifier) {
    val queues = content.zone.ordered(content.queues)
    Stage(content, modifier, queues.isEmpty()) { width, height, gap ->
        val onPage = min(queues.size, BOARD_PAGE_SIZE)
        val columns = if (onPage <= BOARD_SINGLE_COLUMN_MAX) 1 else 2
        val rows = ceil(onPage / columns.toFloat()).toInt()
        // A board of a few queues keeps rows of six-row height rather than stretching them over the screen.
        val rowHeight = minOf((height - gap * (rows - 1)) / rows, (height - gap * (BOARD_SINGLE_COLUMN_MAX - 1)) / BOARD_SINGLE_COLUMN_MAX)
        val columnWidth = (width - gap * (columns - 1)) / columns
        Paged(queues, BOARD_PAGE_SIZE) { page ->
            // Columns start at the same top, so an odd count leaves the last slot of the right one empty.
            Box(Modifier.fillMaxSize(), Alignment.Center) {
                Row(horizontalArrangement = Arrangement.spacedBy(gap), verticalAlignment = Alignment.Top) {
                    page.chunked(rows).forEach { column ->
                        Column(verticalArrangement = Arrangement.spacedBy(gap)) {
                            column.forEach { BoardRow(it, columnWidth, rowHeight) }
                        }
                    }
                }
            }
        }
    }
}

/** The spotlight queue on the left 64% of the width, the others as rows on the right, 8 to a page. */
@Composable
internal fun FeaturedBeside(content: TemplateContent, modifier: Modifier = Modifier) {
    val arranged = content.zone.arrange(content.queues)
    Stage(content, modifier, arranged.spotlight == null) { width, height, gap ->
        val spotlight = arranged.spotlight!!
        if (arranged.others.isEmpty()) {
            Spotlight(spotlight, width, height)
            return@Stage
        }
        val spotlightWidth = (width - gap) * SPOTLIGHT_SHARE
        val othersWidth = width - gap - spotlightWidth
        val rowHeight = (height - gap * (BESIDE_PAGE_SIZE - 1)) / BESIDE_PAGE_SIZE
        Row(Modifier.fillMaxSize(), Arrangement.spacedBy(gap)) {
            Spotlight(spotlight, spotlightWidth, height)
            Paged(arranged.others, BESIDE_PAGE_SIZE) { page ->
                Column(Modifier.testTag(ZoneTags.OTHERS), Arrangement.spacedBy(gap)) {
                    page.forEach { BoardRow(it, othersWidth, rowHeight) }
                }
            }
        }
    }
}

/** The spotlight queue across the top 64% of the height, the others as tiles along the bottom, 6 to a page. */
@Composable
internal fun FeaturedAbove(content: TemplateContent, modifier: Modifier = Modifier) {
    val arranged = content.zone.arrange(content.queues)
    Stage(content, modifier, arranged.spotlight == null) { width, height, gap ->
        val spotlight = arranged.spotlight!!
        if (arranged.others.isEmpty()) {
            Spotlight(spotlight, width, height)
            return@Stage
        }
        val spotlightHeight = (height - gap) * SPOTLIGHT_SHARE
        val othersHeight = height - gap - spotlightHeight
        val columns = min(arranged.others.size, ABOVE_PAGE_SIZE)
        val cellWidth = (width - gap * (columns - 1)) / columns
        Column(Modifier.fillMaxSize(), Arrangement.spacedBy(gap)) {
            Spotlight(spotlight, width, spotlightHeight)
            Paged(arranged.others, ABOVE_PAGE_SIZE) { page ->
                Row(Modifier.testTag(ZoneTags.OTHERS), Arrangement.spacedBy(gap)) {
                    page.forEach { Tile(it, cellWidth, othersHeight) }
                }
            }
        }
    }
}

/**
 * Every queue as a row in a column on the left quarter, 12 to a page, and the spotlight queue's
 * video on the other three quarters.
 */
@Composable
internal fun QueuesBesideVideo(content: TemplateContent, modifier: Modifier = Modifier) {
    val queues = content.zone.ordered(content.queues)
    Stage(content, modifier, queues.isEmpty()) { width, height, gap ->
        val columnWidth = (width - gap) * COLUMN_SHARE
        val videoWidth = width - gap - columnWidth
        val rows = min(queues.size, COLUMN_PAGE_SIZE)
        // A few queues keep rows of a full page's height: a row's icon, number and padding grow with it,
        // and in a quarter-width column taller rows leave a name too little room to break between words.
        val rowHeight = (height - gap * (COLUMN_PAGE_SIZE - 1)) / COLUMN_PAGE_SIZE
        Row(Modifier.fillMaxSize(), Arrangement.spacedBy(gap)) {
            Paged(queues, COLUMN_PAGE_SIZE) { page ->
                Column(Modifier.size(columnWidth, height).testTag(ZoneTags.OTHERS), Arrangement.spacedBy(gap, Alignment.CenterVertically)) {
                    page.forEach { BoardRow(it, columnWidth, rowHeight) }
                }
            }
            VideoArea(content, content.zone.videoQueue(content.queues)!!, videoWidth, height)
        }
    }
}

/** The spotlight queue's tile on the left 36% of the width, its own video on the right 64%. */
@Composable
internal fun FeaturedBesideVideo(content: TemplateContent, modifier: Modifier = Modifier) {
    val spotlight = content.zone.videoQueue(content.queues)
    Stage(content, modifier, spotlight == null) { width, height, gap ->
        val tileWidth = (width - gap) * FEATURED_VIDEO_TILE_SHARE
        Row(Modifier.fillMaxSize(), Arrangement.spacedBy(gap)) {
            Spotlight(spotlight!!, tileWidth, height)
            VideoArea(content, spotlight, width - gap - tileWidth, height)
        }
    }
}

/** The spotlight queue's video across the top 78% of the height, every queue's tile in a strip below, 6 to a page. */
@Composable
internal fun VideoAboveStrip(content: TemplateContent, modifier: Modifier = Modifier) {
    val queues = content.zone.ordered(content.queues)
    Stage(content, modifier, queues.isEmpty()) { width, height, gap ->
        val videoHeight = (height - gap) * VIDEO_STRIP_VIDEO_SHARE
        val stripHeight = height - gap - videoHeight
        val columns = min(queues.size, STRIP_PAGE_SIZE)
        val cellWidth = (width - gap * (columns - 1)) / columns
        Column(Modifier.fillMaxSize(), Arrangement.spacedBy(gap)) {
            VideoArea(content, content.zone.videoQueue(content.queues)!!, width, videoHeight)
            Paged(queues, STRIP_PAGE_SIZE) { page ->
                Row(Modifier.testTag(ZoneTags.OTHERS), Arrangement.spacedBy(gap)) {
                    page.forEach { Tile(it, cellWidth, stripHeight) }
                }
            }
        }
    }
}

/**
 * The one video area of a video layout: [queue]'s own link, with nothing drawn over it (YouTube's
 * rules). A queue with no playable link shows its number large instead, never a black hole.
 */
@Composable
private fun VideoArea(content: TemplateContent, queue: Queue, width: Dp, height: Dp) {
    val playable = classifyLegacyVideoUrl(queue.videoUrl).let { it is LegacyVideo.Direct || it is LegacyVideo.YouTube }
    Box(Modifier.size(width, height).testTag(ZoneTags.VIDEO)) {
        if (playable) {
            content.video(queue, Modifier.fillMaxSize())
        } else {
            Box(Modifier.fillMaxSize().background(Color(queue.backgroundColor.toInt())), Alignment.Center) {
                BasicText(
                    text = queue.number.toString(),
                    style = TextStyle(color = Color(queue.foregroundColor.toInt()), fontSize = (min(width.value, height.value) * 0.6f).sp, fontWeight = FontWeight.Bold),
                    modifier = Modifier.testTag(ZoneTags.VIDEO_NUMBER),
                )
            }
        }
    }
}

/** The spotlight queue alone, over the whole screen. */
@Composable
internal fun SingleQueue(content: TemplateContent, modifier: Modifier = Modifier) {
    val arranged = content.zone.arrange(content.queues)
    Stage(content, modifier, arranged.spotlight == null) { width, height, _ ->
        Spotlight(arranged.spotlight!!, width, height)
    }
}

/**
 * Black, inset by the screen's safe area on every edge, with the room left as [body]'s width,
 * height and the gap between its cells. Draws [ZoneTags.NO_QUEUES] instead when there is [nothing].
 */
@Composable
private fun Stage(
    content: TemplateContent,
    modifier: Modifier,
    nothing: Boolean,
    body: @Composable (width: Dp, height: Dp, gap: Dp) -> Unit,
) {
    BoxWithConstraints(modifier.fillMaxSize().background(Color.Black)) {
        val inset = content.safeAreaPercent / 100f
        val screenHeight = maxHeight
        val horizontal = maxWidth * inset
        val vertical = screenHeight * inset
        val width = maxWidth - horizontal * 2
        val height = screenHeight - vertical * 2
        Box(Modifier.fillMaxSize().padding(horizontal = horizontal, vertical = vertical), Alignment.Center) {
            if (nothing) {
                Text("No queues yet", Modifier.testTag(ZoneTags.NO_QUEUES), color = Color.White.copy(alpha = 0.6f), fontSize = (screenHeight.value / 15f).sp)
            } else {
                body(width, height, (screenHeight.value / 135f).dp)
            }
        }
    }
}

/** The pages of [items], turning every [PAGE_MILLIS]; one page stays put. */
@Composable
private fun <T> Paged(items: List<T>, pageSize: Int, content: @Composable (List<T>) -> Unit) {
    val pages = items.pages(pageSize)
    var index by remember { mutableIntStateOf(0) }
    LaunchedEffect(pages.size) {
        index = 0
        while (pages.size > 1) {
            delay(PAGE_MILLIS)
            index = (index + 1) % pages.size
        }
    }
    content(pages[index.coerceAtMost(pages.lastIndex)])
}

@Composable
private fun Spotlight(queue: Queue, width: Dp, height: Dp) =
    Tile(queue, width, height, Modifier.testTag(ZoneTags.SPOTLIGHT))

@Composable
private fun Tile(queue: Queue, width: Dp, height: Dp, modifier: Modifier = Modifier) {
    val scale = min(width.value / TILE_WIDTH, height.value / TILE_HEIGHT)
    QueueTile(queue, modifier.size(width, height), scale = scale)
}

@Composable
private fun BoardRow(queue: Queue, width: Dp, height: Dp) {
    val foreground = Color(queue.foregroundColor.toInt())
    val nameSize = remember(height) { boardNameSize(height) }
    Row(
        modifier = Modifier.size(width, height).background(Color(queue.backgroundColor.toInt())).padding(horizontal = height * 0.3f),
        horizontalArrangement = Arrangement.spacedBy(height * 0.2f),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // A slot of one width for every icon, so the names start in a line.
        Box(Modifier.size(height * 0.6f), Alignment.Center) {
            QueueIcon(codePoint = queue.icon, color = foreground, size = (height.value * 0.5f).sp)
        }
        // A new text node per height, as in QueueTile: a name already on screen keeps its old size otherwise.
        key(height) {
            BasicText(
                text = queue.name,
                style = TextStyle(color = foreground, fontWeight = FontWeight.Bold),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                autoSize = nameSize,
                modifier = Modifier.weight(1f),
            )
        }
        BasicText(
            text = queue.number.toString(),
            style = TextStyle(color = foreground, fontSize = (height.value * 0.62f).sp, fontWeight = FontWeight.Bold),
        )
    }
}

/** A row's name, as a tile's: the largest size on one line, else wrapping between whole words, down to two lines in the row. */
private fun boardNameSize(height: Dp) = WholeWordsAutoSize(
    min = (height.value * 0.22f).sp,
    oneLineMin = (height.value * 0.3f).sp,
    max = (height.value * 0.42f).sp,
    step = (height.value / 60f).coerceAtLeast(0.25f).sp,
)

internal data class GridShape(val columns: Int, val rows: Int)

/** Columns and rows that fit [count] tiles (1..24) on a 16:9 screen with tiles near the screen's own proportions. */
internal fun gridShape(count: Int): GridShape = when {
    count <= 1 -> GridShape(1, 1)
    count == 2 -> GridShape(2, 1)
    count == 3 -> GridShape(3, 1)
    count == 4 -> GridShape(2, 2)
    count <= 6 -> GridShape(3, 2)
    count <= 8 -> GridShape(4, 2)
    count == 9 -> GridShape(3, 3)
    count <= 12 -> GridShape(4, 3)
    count <= 15 -> GridShape(5, 3)
    count == 16 -> GridShape(4, 4)
    count <= 20 -> GridShape(5, 4)
    else -> GridShape(6, 4)
}
