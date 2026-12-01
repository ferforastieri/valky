package com.ferforastieri.valky.feature.lights

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.google.zxing.BarcodeFormat
import com.journeyapps.barcodescanner.BarcodeEncoder
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composables.icons.lucide.*
import com.ferforastieri.valky.R
import com.ferforastieri.valky.core.design.AnimatedBulbIcon
import com.ferforastieri.valky.core.design.ValkyBottomSheet
import com.ferforastieri.valky.core.design.lightTint
import com.ferforastieri.valky.core.design.LightPresetHues
import com.ferforastieri.valky.core.design.warmWhiteColor
import com.ferforastieri.valky.core.model.*
import com.ferforastieri.valky.core.design.SkeletonList
import com.ferforastieri.valky.core.design.ValkySkeleton

@Composable fun LightsScreen(admin:Boolean,onLight:(String)->Unit,vm:LightsViewModel=hiltViewModel()){
    LifecycleResumeEffect(Unit){vm.setActive(true);onPauseOrDispose{vm.setActive(false)}}
    val state by vm.state.collectAsStateWithLifecycle()
    val importState by vm.importState.collectAsStateWithLifecycle()
    var removing by remember{mutableStateOf<LightDevice?>(null)}
    var renaming by remember{mutableStateOf<LightDevice?>(null)}
    var adding by rememberSaveable{mutableStateOf(false)}
    Box(Modifier.fillMaxSize()){
        Column(Modifier.fillMaxSize().padding(horizontal=18.dp)){
            state.error?.let{ /* errors surface as a toast */ }
            when{
                state.loading->SkeletonList(rows = 4, horizontal = 0.dp, trailing = true)
                state.lights.isEmpty()->EmptyLighting(admin)
                else->LazyColumn(verticalArrangement=Arrangement.spacedBy(12.dp),contentPadding=PaddingValues(top=12.dp,bottom=96.dp)){
                    items(state.lights,key={it.id}){light->LightCard(light,light.id in state.busy,{vm.control(light.id,LightStatePatch(power=!light.state.power))},{onLight(light.id)},if(admin){{removing=light}}else null,{vm.toggleFavorite(light.id,!light.favorite)},if(admin){{renaming=light}}else null,{vm.control(light.id,it)})}
                }
            }
        }
        if(admin)FloatingActionButton(
            onClick={adding=true},
            modifier=Modifier.align(Alignment.BottomEnd).padding(end=20.dp,bottom=18.dp),
            containerColor=MaterialTheme.colorScheme.secondary,
            contentColor=MaterialTheme.colorScheme.onSecondary,
        ){Icon(Lucide.Plus,stringResource(R.string.add_light))}
    }
    if(adding)LightRegisterSheet(
        state=state,
        onScan={vm.scanForLights()},
        onSubmit={input,done->vm.register(input,done)},
        onImport={adding=false;vm.openImport()},
        onDismiss={adding=false;vm.clearRegistration()},
    )
    if(importState.open)TuyaImportSheet(
        state=importState,
        onUserCode=vm::setImportUserCode,
        onStart=vm::startImport,
        onToggle=vm::toggleImportDevice,
        onApply=vm::applyImport,
        onDismiss=vm::closeImport,
    )
    renaming?.let{light->LightNameSheet(light,{renaming=null}){name->vm.rename(light.id,name){renaming=null}}}
    removing?.let{light->AlertDialog(onDismissRequest={removing=null},title={Text(stringResource(R.string.remove_light_title))},text={Text(stringResource(R.string.remove_light_body,light.name))},dismissButton={TextButton(onClick={removing=null}){Text(stringResource(R.string.cancel))}},confirmButton={Button(onClick={vm.delete(light.id){removing=null}},colors=ButtonDefaults.buttonColors(containerColor=MaterialTheme.colorScheme.error)){Text(stringResource(R.string.remove))}})}
}

@Composable private fun EmptyLighting(admin:Boolean){
    Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center){
        Surface(shape=MaterialTheme.shapes.large,color=MaterialTheme.colorScheme.surface,border=BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant),shadowElevation=3.dp){
            Column(Modifier.padding(horizontal=26.dp,vertical=24.dp).widthIn(max=340.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(10.dp)){
                Surface(shape=CircleShape,color=MaterialTheme.colorScheme.secondaryContainer){Icon(Lucide.LightbulbOff,null,Modifier.padding(11.dp).size(28.dp),tint=MaterialTheme.colorScheme.onSecondaryContainer)}
                Text(stringResource(R.string.no_lights),fontWeight=FontWeight.SemiBold,style=MaterialTheme.typography.titleMedium)
                Text(stringResource(if(admin)R.string.no_lights_body_admin else R.string.no_lights_body),color=MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.bodyMedium,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
            }
        }
    }
}

/**
 * Card da lâmpada no mesmo padrão dos outros dispositivos: ícone à esquerda,
 * nome e situação no meio, ações à direita. O card é sempre igual — quem mostra
 * o estado é o ícone da lâmpada. Tocar no card abre a página; tocar na lâmpada
 * liga ou desliga.
 */
@Composable internal fun LightCard(light:LightDevice,busy:Boolean,onPower:()->Unit,onOpen:()->Unit,onRemove:(()->Unit)?,onFavorite:(()->Unit)?=null,onEdit:(()->Unit)?=null,onQuick:((LightStatePatch)->Unit)?=null){
    val on=light.state.power
    Card(onClick=onOpen,colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface),border=BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant)){
        Column(Modifier.fillMaxWidth()){
        Row(Modifier.fillMaxWidth().padding(16.dp),verticalAlignment=Alignment.CenterVertically){
            Surface(
                onClick=onPower,
                enabled=light.state.online,
                shape=CircleShape,
                color=MaterialTheme.colorScheme.secondaryContainer,
            ){AnimatedBulbIcon(on&&light.state.online,lightTint(light.state.mode,light.state.color.hue,light.state.color.saturation,light.state.color.value,light.state.temperatureKelvin),offTint=MaterialTheme.colorScheme.onSecondaryContainer,modifier=Modifier.padding(7.dp),size=34.dp,contentDescription=stringResource(R.string.light_toggle))}
            Spacer(Modifier.width(13.dp))
            Column(Modifier.weight(1f)){
                Text(light.name,fontWeight=FontWeight.SemiBold)
                Text(
                    listOfNotNull(
                        when{
                            // Fora do ar é fora do ar: respondendo, o aviso antigo não vale.
                            !light.state.online&&light.setupStatus=="failed"->light.setupError.ifBlank{stringResource(R.string.light_setup_failed)}
                            !light.state.online&&light.setupStatus!="ready"->stringResource(R.string.light_setup_pending)
                            !light.state.online->stringResource(R.string.unavailable)
                            else->"${stringResource(if(on)R.string.favorite_light_on else R.string.favorite_light_off)} · ${light.state.brightness}%"
                        },
                    ).joinToString(" · "),
                    style=MaterialTheme.typography.bodySmall,
                    color=if(!light.state.online)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines=2,
                )
            }
            onFavorite?.let{IconButton(onClick=it){Icon(Lucide.Star,stringResource(if(light.favorite)R.string.unfavorite else R.string.favorite),tint=if(light.favorite)MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant)}}
            onEdit?.let{IconButton(onClick=it){Icon(Lucide.Pencil,stringResource(R.string.edit),tint=MaterialTheme.colorScheme.onSurfaceVariant)}}
            onRemove?.let{IconButton(onClick=it){Icon(Lucide.Trash2,stringResource(R.string.remove),tint=MaterialTheme.colorScheme.error)}}

        }
        // Ajuste rápido direto no cartão: cor e brilho sem abrir a página. Some
        // quando a lâmpada está fora do ar — aí só o estado importa.
        if(onQuick!=null&&light.state.online&&(light.capabilities.color||light.capabilities.brightness)){
            LightQuickControls(light,onQuick)
        }
        }
    }
}

@Composable private fun LightQuickControls(light:LightDevice,onQuick:(LightStatePatch)->Unit){
    val state=light.state
    val colorMode=state.mode=="color"
    // O brilho do modo colorido é o valor da cor; no branco é o brilho normal.
    val current=if(colorMode)state.color.value else state.brightness
    var value by remember(light.id){mutableFloatStateOf(current.coerceIn(1,100).toFloat())}
    // O servidor devolve o novo estado depois do comando: se ele mudou por fora,
    // o controle acompanha; durante o arrasto o valor local manda.
    LaunchedEffect(light.id,colorMode,state.brightness,state.color.value){
        value=(if(colorMode)state.color.value else state.brightness).coerceIn(1,100).toFloat()
    }
    val brightnessLabel=stringResource(R.string.light_quick_brightness)
    fun patch(pct:Int)=if(colorMode)LightStatePatch(power=true,mode="color",color=LightColor(state.color.hue,state.color.saturation.coerceAtLeast(1),pct))
        else LightStatePatch(power=true,mode="white",brightness=pct)
    // Largura cheia: o ajuste usa o cartão inteiro, e não só a coluna do nome.
    // O respiro entre as cores e a barra de brilho é o mesmo em todos os cartões.
    Column(Modifier.fillMaxWidth().padding(horizontal=16.dp).padding(bottom=12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        if(light.capabilities.color)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
            QuickDot(
                color=warmWhiteColor(state.temperatureKelvin.coerceIn(2700,6500)),
                selected=!colorMode,
                description=stringResource(R.string.light_quick_white),
            ){onQuick(LightStatePatch(power=true,mode="white",temperatureKelvin=state.temperatureKelvin))}
            LightPresetHues.forEach{hue->
                QuickDot(
                    color=Color.hsv(hue.toFloat(),.88f,.97f),
                    selected=colorMode&&kotlin.math.abs(state.color.hue-hue)<=4,
                    description=stringResource(R.string.light_quick_color_value,hue),
                ){onQuick(LightStatePatch(power=true,mode="color",color=LightColor(hue,100,(if(colorMode)state.color.value else state.brightness).coerceAtLeast(20))))}
            }
        }
        // A barra usa a largura toda do cartão: as bordas ficam na mesma coluna
        // das cores acima, sem o ícone empurrando o trilho para a direita.
        val aura=if(colorMode)Color.hsv(state.color.hue.toFloat(),state.color.saturation.coerceIn(1,100)/100f,(value/100f).coerceAtLeast(.25f))
            else warmWhiteColor(state.temperatureKelvin.coerceIn(2700,6500))
        GradientBar(
            brush=Brush.horizontalGradient(listOf(MaterialTheme.colorScheme.surface,aura)),
            value=((value-1f)/99f).coerceIn(0f,1f),
            enabled=true,
            height=34.dp,
            modifier=Modifier.semantics{contentDescription=brightnessLabel},
            onChange={fraction->value=1f+fraction*99f},
            onFinished={onQuick(patch(value.toInt().coerceIn(1,100)))},
            overlay={
                Row(Modifier.align(Alignment.CenterStart).padding(start=14.dp),verticalAlignment=Alignment.CenterVertically){
                    Icon(Lucide.Sun,null,Modifier.size(15.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.width(6.dp))
                    Text("${value.toInt()}%",style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
        )
    }
}

@Composable private fun QuickDot(color:Color,selected:Boolean,description:String,onClick:()->Unit){
    Box(
        Modifier.size(26.dp)
            .clip(CircleShape)
            .background(color)
            .border(if(selected)2.dp else 1.dp,if(selected)MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.outlineVariant,CircleShape)
            .clickable(onClick=onClick)
            .semantics{contentDescription=description},
    )
}

@Composable private fun LightRegisterSheet(
    state:LightsState,
    onScan:()->Unit,
    onSubmit:(LightRegistration,(Boolean)->Unit)->Unit,
    onImport:()->Unit,
    onDismiss:()->Unit,
){
    val running=state.registering
    var name by rememberSaveable{mutableStateOf("")}
    var address by rememberSaveable{mutableStateOf("")}
    var deviceId by rememberSaveable{mutableStateOf("")}
    var localKey by rememberSaveable{mutableStateOf("")}
    var productId by rememberSaveable{mutableStateOf("")}
    val ready=address.isNotBlank()&&deviceId.isNotBlank()&&localKey.trim().length==16&&!running
    ValkyBottomSheet(
        title=stringResource(R.string.add_light),
        onDismiss=onDismiss,
        dismissEnabled=!running,
        dismissByOutsideTap=false,
        actions={
            TextButton(onClick=onDismiss,enabled=!running){Text(stringResource(R.string.cancel))}
            Button(
                onClick={onSubmit(LightRegistration(address=address.trim(),deviceId=deviceId.trim(),localKey=localKey.trim(),name=name.trim(),productId=productId.trim())){ok->if(ok)onDismiss()}},
                enabled=ready,
            ){Text(stringResource(R.string.save))}
        },
    ){
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(10.dp)){
            Text(stringResource(R.string.light_register_intro),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            OutlinedButton(onClick=onImport,enabled=!running,modifier=Modifier.fillMaxWidth()){
                Text(stringResource(R.string.tuya_import_open))
            }
            Text(stringResource(R.string.tuya_import_manual_hint),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            state.registrationError?.let{Text(it,color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)}
            OutlinedTextField(name,{name=it},Modifier.fillMaxWidth(),label={Text(stringResource(R.string.light_name))},singleLine=true,enabled=!running)
            Row(verticalAlignment=Alignment.CenterVertically){
                Text(stringResource(R.string.light_register_network),Modifier.weight(1f),fontWeight=FontWeight.SemiBold,style=MaterialTheme.typography.bodyMedium)
                TextButton(onClick=onScan,enabled=!running&&!state.scanning){
                    Text(stringResource(R.string.light_register_scan))
                }
            }
            state.candidates.forEach{candidate->
                Surface(onClick={address=candidate.address;if(candidate.deviceId.isNotBlank())deviceId=candidate.deviceId;if(candidate.productKey.isNotBlank())productId=candidate.productKey},modifier=Modifier.fillMaxWidth(),shape=MaterialTheme.shapes.medium,color=MaterialTheme.colorScheme.surfaceVariant){
                    Row(Modifier.fillMaxWidth().padding(horizontal=14.dp,vertical=10.dp),verticalAlignment=Alignment.CenterVertically){
                        Icon(Lucide.Wifi,null,Modifier.size(18.dp),tint=MaterialTheme.colorScheme.secondary)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)){
                            Text(candidate.address,style=MaterialTheme.typography.bodyMedium)
                            if(candidate.deviceId.isNotBlank())Text(candidate.deviceId,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            OutlinedTextField(address,{address=it},Modifier.fillMaxWidth(),label={Text(stringResource(R.string.light_register_address))},singleLine=true,enabled=!running,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Uri))
            OutlinedTextField(deviceId,{deviceId=it},Modifier.fillMaxWidth(),label={Text(stringResource(R.string.light_register_device_id))},singleLine=true,enabled=!running)
            OutlinedTextField(localKey,{localKey=it},Modifier.fillMaxWidth(),label={Text(stringResource(R.string.light_register_key))},singleLine=true,enabled=!running)
            Text(stringResource(R.string.light_register_hint),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/**
 * Importa as lâmpadas que já estão na conta Tuya. O backend gera o QR, guarda a
 * chave local e valida cada lâmpada antes de gravar; o app só escolhe quais
 * importar.
 */
@Composable private fun TuyaImportSheet(
    state:TuyaImportState,
    onUserCode:(String)->Unit,
    onStart:()->Unit,
    onToggle:(String)->Unit,
    onApply:()->Unit,
    onDismiss:()->Unit,
){
    val authorized=state.status=="authorized"
    val finished=state.imported.isNotEmpty()||state.failed.isNotEmpty()
    val canRetry=state.sessionId.isNotBlank()&&(state.status=="expired"||state.status=="error")
    val qrBitmap=remember(state.qrContent){
        state.qrContent.takeIf{it.isNotBlank()}?.let{runCatching{BarcodeEncoder().encodeBitmap(it,BarcodeFormat.QR_CODE,720,720)}.getOrNull()}
    }
    ValkyBottomSheet(
        title=stringResource(R.string.tuya_import_title),
        onDismiss=onDismiss,
        dismissEnabled=!state.applying,
        dismissByOutsideTap=!state.applying,
        actions={
            TextButton(onClick=onDismiss,enabled=!state.applying){Text(stringResource(if(finished)R.string.close else R.string.cancel))}
            when{
                state.sessionId.isBlank()||canRetry->Button(onClick=onStart,enabled=!state.starting&&state.userCode.isNotBlank()&&!state.applying){
                    Text(stringResource(if(state.starting)R.string.tuya_import_generating else if(canRetry)R.string.tuya_import_retry else R.string.tuya_import_generate_qr))
                }
                authorized&&!finished->Button(onClick=onApply,enabled=!state.applying&&state.selected.isNotEmpty()){
                    Text(stringResource(R.string.tuya_import_apply,state.selected.size))
                }
            }
        },
    ){
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text(stringResource(R.string.tuya_import_intro),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
            state.error?.let{Text(it,color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)}
            when{
                state.sessionId.isBlank()->{
                    OutlinedTextField(state.userCode,onUserCode,Modifier.fillMaxWidth(),label={Text(stringResource(R.string.tuya_import_user_code))},singleLine=true,enabled=!state.starting)
                    Text(stringResource(R.string.tuya_import_user_code_hint),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
                !authorized->{
                    if(qrBitmap!=null)Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center){
                        Image(qrBitmap.asImageBitmap(),contentDescription=stringResource(R.string.tuya_import_title),modifier=Modifier.size(260.dp).background(Color.White,MaterialTheme.shapes.medium).padding(12.dp))
                    }
                    Text(stringResource(R.string.tuya_import_qr_instruction),style=MaterialTheme.typography.bodyMedium)
                    if(state.status=="pending"||state.status.isBlank()){
                        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                            CircularProgressIndicator(Modifier.size(18.dp),strokeWidth=2.dp)
                            Text(stringResource(R.string.tuya_import_waiting),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    if(canRetry)Text(stringResource(R.string.tuya_import_expired),color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)
                }
                else->{
                    if(state.devices.isEmpty()){
                        Text(stringResource(R.string.tuya_import_empty),color=MaterialTheme.colorScheme.onSurfaceVariant)
                    }else{
                        Text(stringResource(R.string.tuya_import_authorized),fontWeight=FontWeight.SemiBold)
                        state.devices.forEach{device->
                            val eligible=device.hasLocalKey&&!device.sub
                            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                                Checkbox(checked=device.deviceId in state.selected,onCheckedChange={if(eligible)onToggle(device.deviceId)},enabled=eligible&&!state.applying)
                                Column(Modifier.weight(1f)){
                                    Text(device.name.ifBlank{device.deviceId},fontWeight=FontWeight.Medium)
                                    val details=listOfNotNull(
                                        device.ip.takeIf{it.isNotBlank()},
                                        if(device.ip.isBlank()&&device.hasLocalKey&&!device.sub)stringResource(R.string.tuya_import_lookup)else null,
                                        when{
                                            device.sub||!device.hasLocalKey->stringResource(R.string.tuya_import_no_key)
                                            !device.online->stringResource(R.string.tuya_import_offline)
                                            else->null
                                        },
                                    ).joinToString(" · ")
                                    if(details.isNotBlank())Text(details,style=MaterialTheme.typography.bodySmall,color=if(!device.online||!device.hasLocalKey)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                    if(finished){
                        Text(stringResource(R.string.tuya_import_done),fontWeight=FontWeight.SemiBold)
                        state.imported.forEach{item->Text("✓ ${item.light.name}")}
                        state.failed.forEach{failure->Text("✗ ${failure.deviceId}: ${failure.error}",color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)}
                    }
                    if(state.applying){
                        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                            CircularProgressIndicator(Modifier.size(18.dp),strokeWidth=2.dp)
                            Text(stringResource(R.string.tuya_import_applying),style=MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
}

@Composable private fun LightNameSheet(light:LightDevice,onDismiss:()->Unit,onSave:(String)->Unit){
    var name by remember(light.id){mutableStateOf(light.name)}
    ValkyBottomSheet(title=stringResource(R.string.light_edit),onDismiss=onDismiss,actions={
        TextButton(onClick=onDismiss){Text(stringResource(R.string.cancel))}
        Button(onClick={onSave(name.trim())},enabled=name.isNotBlank()){Text(stringResource(R.string.save))}
    }){
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(10.dp)){
            OutlinedTextField(name,{name=it},Modifier.fillMaxWidth(),label={Text(stringResource(R.string.light_name))},singleLine=true)
        }
    }
}
