package com.ferforastieri.valky.core.design

import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import com.ferforastieri.valky.R

@Composable
fun ValkyMark(modifier: Modifier = Modifier) {
    // A marca oficial (câmera com asa) vive em PNG, a mesma do ícone do
    // aplicativo, do painel e da landing. A ilustração já tem as cores da
    // identidade, então não recebe tint.
    Image(
        painter = painterResource(R.drawable.valky_symbol),
        contentDescription = null,
        modifier = modifier,
    )
}
