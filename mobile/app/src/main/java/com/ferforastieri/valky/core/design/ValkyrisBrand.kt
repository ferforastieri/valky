package com.ferforastieri.valky.core.design

import androidx.compose.foundation.Image
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import com.ferforastieri.valky.R

@Composable
fun ValkyMark(modifier: Modifier = Modifier) {
    // A marca oficial (pena em voo) vive em vetor, a mesma do ícone do
    // aplicativo, do painel e da landing: uma fonte só para a marca. No tema
    // escuro o roxo da identidade fica apagado; o tint usa o roxo claro.
    Image(
        painter = painterResource(R.drawable.valky_symbol),
        contentDescription = null,
        modifier = modifier,
        colorFilter = ColorFilter.tint(MaterialTheme.colorScheme.primary),
    )
}
