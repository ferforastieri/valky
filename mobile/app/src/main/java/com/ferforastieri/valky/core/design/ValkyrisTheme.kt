package com.ferforastieri.valky.core.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.dp

// Paleta Valkyris: roxo da pena (#7A0BC0), ameixa do wordmark (#3D075A) e
// lavanda da identidade (#F5EDFD), com neutros arroxeados para o texto e os
// fundos continuarem legíveis.
val CanvasLight=Color(0xFFF7F1FD);val SurfaceLight=Color(0xFFFFFCFE);val InkLight=Color(0xFF2B0A3E);val MutedLight=Color(0xFF6D5B7C);val SignalLight=Color(0xFF7A0BC0);val AlarmLight=Color(0xFFDC4A44)
val CanvasDark=Color(0xFF150A1E);val SurfaceDark=Color(0xFF1E0F2A);val InkDark=Color(0xFFF7EEFB);val MutedDark=Color(0xFFB7A4C4);val SignalDark=Color(0xFFC089EA);val AlarmDark=Color(0xFFFF8A80)
object ColorTokens {
    // Tile dos ícones de destaque. Segue o tema como os outros cartões: claro no
    // tema claro (com ícone roxo) e escuro no escuro — antes era um quadrado
    // preto fixo, que destoava no tema claro.
    val BrandTile:Color @Composable @ReadOnlyComposable get()=MaterialTheme.colorScheme.secondaryContainer
    val OnBrandTile:Color @Composable @ReadOnlyComposable get()=MaterialTheme.colorScheme.secondary
}
private val light=lightColorScheme(
    primary=Color(0xFF7A0BC0),onPrimary=Color(0xFFFFFFFF),primaryContainer=Color(0xFFEEDFFA),onPrimaryContainer=Color(0xFF3D075A),
    secondary=Color(0xFF5E0693),onSecondary=Color(0xFFFFFFFF),secondaryContainer=Color(0xFFEFE0FA),onSecondaryContainer=Color(0xFF3D075A),
    tertiary=MutedLight,onTertiary=Color(0xFFFFFFFF),tertiaryContainer=Color(0xFFF0E3FA),onTertiaryContainer=InkLight,
    error=AlarmLight,onError=Color(0xFFFFFFFF),errorContainer=Color(0xFFFBE1DF),onErrorContainer=Color(0xFF6A1A17),
    background=CanvasLight,onBackground=InkLight,surface=SurfaceLight,onSurface=InkLight,
    surfaceVariant=Color(0xFFF0E3FA),onSurfaceVariant=MutedLight,surfaceContainerLow=Color(0xFFFBF6FE),
    outline=Color(0xFFDCC8EC),outlineVariant=Color(0xFFE8DAF3),
)
private val dark=darkColorScheme(
    primary=Color(0xFFC089EA),onPrimary=Color(0xFF2B0A3E),primaryContainer=Color(0xFF4A1E63),onPrimaryContainer=Color(0xFFF3E3FB),
    secondary=Color(0xFFA85BE0),onSecondary=Color(0xFF1E0729),secondaryContainer=Color(0xFF4A1E63),onSecondaryContainer=Color(0xFFF3E3FB),
    tertiary=MutedDark,onTertiary=Color(0xFF1E0729),tertiaryContainer=Color(0xFF2E1A3D),onTertiaryContainer=InkDark,
    error=AlarmDark,onError=Color(0xFF3A0A12),errorContainer=Color(0xFF4A1020),onErrorContainer=Color(0xFFFFDAD6),
    background=CanvasDark,onBackground=InkDark,surface=SurfaceDark,onSurface=InkDark,
    surfaceVariant=Color(0xFF291537),onSurfaceVariant=MutedDark,surfaceContainerLow=Color(0xFF1A0C25),
    outline=Color(0xFF4A2F5E),outlineVariant=Color(0xFF38234A),
)
// A marca é uma serifa de alto contraste: a mesma família vale para TODOS os
// textos do app, como na landing e no painel.
private val display=androidx.compose.ui.text.font.FontFamily.Serif
private val base=Typography()
private val typography=base.copy(
    displayLarge=base.displayLarge.copy(fontFamily=display),
    displayMedium=base.displayMedium.copy(fontFamily=display),
    displaySmall=base.displaySmall.copy(fontFamily=display),
    headlineLarge=TextStyle(fontFamily=display,fontSize=40.sp,lineHeight=44.sp,fontWeight=FontWeight.SemiBold,letterSpacing=(-.8).sp),
    headlineMedium=TextStyle(fontFamily=display,fontSize=30.sp,lineHeight=35.sp,fontWeight=FontWeight.SemiBold,letterSpacing=(-.5).sp),
    headlineSmall=base.headlineSmall.copy(fontFamily=display),
    titleLarge=TextStyle(fontFamily=display,fontSize=24.sp,lineHeight=29.sp,fontWeight=FontWeight.SemiBold,letterSpacing=(-.2).sp),
    titleMedium=base.titleMedium.copy(fontFamily=display,fontWeight=FontWeight.SemiBold),
    titleSmall=base.titleSmall.copy(fontFamily=display),
    bodyLarge=base.bodyLarge.copy(fontFamily=display),
    bodyMedium=base.bodyMedium.copy(fontFamily=display),
    bodySmall=base.bodySmall.copy(fontFamily=display),
    labelLarge=TextStyle(fontFamily=display,fontSize=14.sp,lineHeight=18.sp,fontWeight=FontWeight.SemiBold),
    labelMedium=base.labelMedium.copy(fontFamily=display),
    labelSmall=base.labelSmall.copy(fontFamily=display),
)
@Composable
fun ValkyTheme(mode:String="system",content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (mode=="dark"||(mode=="system"&&isSystemInDarkTheme())) dark else light,
        shapes = Shapes(
            small = androidx.compose.foundation.shape.RoundedCornerShape(12.dp),
            medium = androidx.compose.foundation.shape.RoundedCornerShape(16.dp),
            large = androidx.compose.foundation.shape.RoundedCornerShape(24.dp),
            extraLarge = androidx.compose.foundation.shape.RoundedCornerShape(28.dp),
        ),
        typography = typography,
        content = content,
    )
}
@Composable fun SignalLine(modifier:Modifier=Modifier,color:Color=MaterialTheme.colorScheme.secondary){Canvas(modifier){val p=Path();p.moveTo(0f,size.height*.58f);p.cubicTo(size.width*.12f,size.height*.58f,size.width*.12f,size.height*.18f,size.width*.24f,size.height*.18f);p.cubicTo(size.width*.36f,size.height*.18f,size.width*.34f,size.height*.84f,size.width*.48f,size.height*.84f);p.cubicTo(size.width*.62f,size.height*.84f,size.width*.6f,size.height*.38f,size.width*.72f,size.height*.38f);p.cubicTo(size.width*.84f,size.height*.38f,size.width*.86f,size.height*.58f,size.width,size.height*.58f);drawPath(p,color,style=Stroke(width=4.dp.toPx(),cap=StrokeCap.Round))}}
