package demo

@Composable
fun Heading(label: String = "Daily rhythm") {
    Text(label, fontSize = 28.sp, fontWeight = FontWeight.Bold, color = Color(0xFF252541))
}

@Preview
@Composable
fun OrbitPreview() {
    Column(
        modifier = Modifier.fillMaxSize().background(Color(0xFFF0EEFF)).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Heading("Focus clock")
        Text(stringResource(R.string.caption), color = colorResource(R.color.subtle))
        Card(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(24.dp)) {
            Column(Modifier.fillMaxWidth().background(Color(0xFF21243D)).padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(18.dp)) {
                Text("DEEP WORK", color = Color(0xFFA6F4CF), fontWeight = FontWeight.Bold)
                Text("25:00", fontSize = 54.sp, color = Color.White)
                Button(onClick = { println("Do not run") }, modifier = Modifier.fillMaxWidth()) {
                    Text("Start session")
                }
            }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Reminders")
            Spacer(Modifier.weight(1f))
            Switch(checked = true, onCheckedChange = {})
        }
    }
}
