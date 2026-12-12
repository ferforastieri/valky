package com.ferforastieri.valky.feature.onboarding

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.ferforastieri.valky.MainViewModel
import com.ferforastieri.valky.R
import com.ferforastieri.valky.core.design.ValkyMark
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import androidx.compose.foundation.shape.CircleShape
import com.ferforastieri.valky.core.design.SkeletonList
import com.ferforastieri.valky.core.design.ValkySkeleton

@Composable
fun OnboardingScreen(viewModel: MainViewModel) {
    var url by remember { mutableStateOf(viewModel.previousServer) }
    var name by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    // Código que o instalador imprime. Só é exigido quando o servidor define
    // VALKY_SETUP_TOKEN; em instalações antigas o campo fica vazio e funciona.
    var setupCode by remember { mutableStateOf("") }
    var accessToken by remember { mutableStateOf("") }
    val error by viewModel.error.collectAsStateWithLifecycle()
    val connecting by viewModel.connecting.collectAsStateWithLifecycle()
    val initialized by viewModel.authInitialized.collectAsStateWithLifecycle()
    val invitation by viewModel.pairingLink.collectAsStateWithLifecycle()
    val firstAccess = invitation != null || initialized == false
    LaunchedEffect(invitation) { invitation?.let { url = it.getQueryParameter("url").orEmpty(); password = ""; confirmation = "" } }
    val scanner = rememberLauncherForActivityResult(ScanContract()) { result ->
        result.contents?.let { viewModel.acceptPairingLink(Uri.parse(it)) }
    }
    AccountSurface {
        AccountHeading(
            if (firstAccess) "Crie sua conta" else "Entre na sua conta",
            if (firstAccess) "Cadastre seu usuário e senha para os próximos acessos." else "Acesse seu perfil com seu usuário e senha.",
        )
        OutlinedTextField(url, { url = it; viewModel.resetAuthStatus() }, label = { Text("Endereço do servidor") }, placeholder = { Text("https://seu-dominio.exemplo") }, singleLine = true, enabled = !connecting && initialized == null && invitation == null, modifier = Modifier.fillMaxWidth())
        if (initialized != null) {
            if (firstAccess) OutlinedTextField(name, { name = it }, label = { Text("Seu nome") }, singleLine = true, enabled = !connecting, modifier = Modifier.fillMaxWidth())
            UsernameField(username, { username = it }, !connecting)
            PasswordField(password, { password = it }, "Senha", !connecting)
            if (firstAccess) {
                Text("Use uma frase com pelo menos 12 caracteres.", style = MaterialTheme.typography.bodySmall)
                PasswordField(confirmation, { confirmation = it }, "Confirmar senha", !connecting)
                if (confirmation.isNotEmpty() && confirmation != password) Text("As senhas precisam ser iguais.", color = MaterialTheme.colorScheme.error)
                OutlinedTextField(setupCode, { setupCode = it }, label = { Text("Código de instalação") }, placeholder = { Text("exibido no fim da instalação") }, singleLine = true, enabled = !connecting, modifier = Modifier.fillMaxWidth())
            }
        }
        error?.let { /* errors surface as a toast */ }
        HorizontalDivider()
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(stringResource(R.string.cloudflare_access), style = MaterialTheme.typography.titleSmall)
            Text(
                stringResource(R.string.cloudflare_access_optional_hint),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        OutlinedTextField(
            value = accessToken,
            onValueChange = { accessToken = it },
            label = { Text(stringResource(R.string.cloudflare_access_token)) },
            placeholder = { Text(stringResource(R.string.cloudflare_access_token_placeholder)) },
            singleLine = false,
            maxLines = 3,
            visualTransformation = PasswordVisualTransformation(),
            enabled = !connecting,
            modifier = Modifier.fillMaxWidth(),
        )
        Button(onClick = {
            when {
                invitation != null -> viewModel.registerAccount(username, password, name, accessToken)
                initialized == null -> viewModel.inspectServer(url, accessToken)
                else -> viewModel.login(url, password, initialized == false, name, username, setupCode, accessToken)
            }
        }, enabled = !connecting && url.isNotBlank() && (initialized == null || username.isNotBlank() && password.isNotEmpty() && (!firstAccess || name.isNotBlank() && password == confirmation && password.toByteArray().size in 12..72)), modifier = Modifier.fillMaxWidth()) {
            Text(if (initialized == null) "Continuar" else if (firstAccess) "Criar conta" else "Entrar")
        }
        if (initialized != null) TextButton(onClick = { viewModel.cancelInvitation(); password = ""; confirmation = "" }, enabled = !connecting, modifier = Modifier.fillMaxWidth()) { Text(if (invitation != null) "Já tenho uma conta" else "Alterar servidor") }
        if (invitation == null) {
            HorizontalDivider()
            Text("Primeiro acesso?", style = MaterialTheme.typography.titleSmall)
            OutlinedButton(onClick = { scanner.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE).setPrompt("Escaneie o convite do administrador").setBeepEnabled(false).setOrientationLocked(false)) }, enabled = !connecting, modifier = Modifier.fillMaxWidth()) { Text("Escanear convite para criar conta") }
        }
    }
}

@Composable
private fun AccountSurface(content: @Composable ColumnScope.() -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize().imePadding()) {
        val viewportHeight = maxHeight
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Column(
                Modifier.fillMaxWidth().heightIn(min = viewportHeight).padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Surface(
                    modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth(),
                    shape = MaterialTheme.shapes.extraLarge,
                    color = MaterialTheme.colorScheme.surface,
                    border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                ) {
                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)
                }
            }
        }
    }
}

@Composable
private fun AccountHeading(title: String, description: String) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        ValkyMark(Modifier.size(64.dp))
        Text(title, modifier = Modifier.fillMaxWidth(), style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center)
        Text(description, modifier = Modifier.fillMaxWidth(), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
    }
}

@Composable
fun UsernameField(value: String, onChange: (String) -> Unit, enabled: Boolean = true) {
    OutlinedTextField(value, onChange, label = { Text("Usuário") }, singleLine = true, enabled = enabled, modifier = Modifier.fillMaxWidth())
}

@Composable
fun PasswordField(value: String, onChange: (String) -> Unit, label: String, enabled: Boolean = true) {
    OutlinedTextField(value, onChange, label = { Text(label) }, visualTransformation = PasswordVisualTransformation(), singleLine = true, enabled = enabled, modifier = Modifier.fillMaxWidth())
}
