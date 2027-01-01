package pro.joaosousa.queuedisplay.tv.ui.templates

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
