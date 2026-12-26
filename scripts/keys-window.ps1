# A normal window for the two keys of the video editing. Started by setup-keys.ts, which reads the answer and saves it.
# The keys go only to that program: they are not shown, not written to a file here and not logged.
param([string]$Need = "supabase,elevenlabs", [string]$Message = "", [string]$SupabasePage = "https://supabase.com/dashboard")
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$messages = @{
  refused = "ElevenLabs לא קיבל את המפתח. צריך ליצור מפתח חדש."
  again   = "אחד המפתחות לא נשמר. אפשר לנסות שוב."
}
$fields = @(
  @{ id = "supabase"; title = "1. המפתח הסודי של Supabase"; hint = "תחת Secret keys, המפתח שמתחיל ב-‎sb_secret_‎"; page = $SupabasePage; looks = '^sb_secret_[\w-]{20,}$'; bad = "זה לא המפתח הנכון. הוא מתחיל ב-‎sb_secret_‎" }
  @{ id = "elevenlabs"; title = "2. המפתח של ElevenLabs"; hint = "Create API key, עם הרשאה ל-Speech to Text בלבד"; page = "https://elevenlabs.io/app/settings/api-keys"; looks = '^sk_[\w-]{20,}$'; bad = "זה לא המפתח הנכון. הוא מתחיל ב-‎sk_‎" }
) | Where-Object { $Need.Split(",") -contains $_.id }

$form = New-Object System.Windows.Forms.Form
$form.Text = "מפתחות לעריכת הסרטונים"
$form.RightToLeft = "Yes"; $form.RightToLeftLayout = $true
$form.Font = New-Object System.Drawing.Font("Segoe UI", 11)
$form.StartPosition = "CenterScreen"; $form.TopMost = $true
$form.FormBorderStyle = "FixedDialog"; $form.MaximizeBox = $false; $form.MinimizeBox = $false
$y = 16

function Add-Text([string]$text, [int]$height, $color) {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = $text; $l.SetBounds(20, $script:y, 560, $height)
  if ($color) { $l.ForeColor = $color }
  $form.Controls.Add($l); $script:y += $height
  return $l
}

[void](Add-Text "מעתיקים כל מפתח בדפדפן, ומדביקים כאן בשדה עם Ctrl+V." 30 $null)
if ($messages[$Message]) { [void](Add-Text $messages[$Message] 30 ([System.Drawing.Color]::Firebrick)) }

$save = New-Object System.Windows.Forms.Button
$inputs = @()
foreach ($f in $fields) {
  $y += 8
  $title = Add-Text $f.title 26 $null
  $title.Font = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Bold)
  [void](Add-Text $f.hint 26 ([System.Drawing.Color]::DimGray))
  $box = New-Object System.Windows.Forms.TextBox
  $box.SetBounds(20, $y, 400, 30); $box.UseSystemPasswordChar = $true; $box.RightToLeft = "No"; $box.AccessibleName = $f.title
  $open = New-Object System.Windows.Forms.Button
  $open.Text = "פתיחת הדף"; $open.SetBounds(430, $y - 1, 150, 32); $open.Tag = $f.page
  $open.Add_Click({ Start-Process $this.Tag })
  $form.Controls.AddRange(@($box, $open)); $y += 34
  $state = Add-Text "עוד לא הודבק" 26 ([System.Drawing.Color]::DimGray)
  $box.Tag = @{ field = $f; state = $state }
  $box.Add_TextChanged({
    $v = $this.Text.Trim(); $t = $this.Tag
    if (-not $v) { $t.state.Text = "עוד לא הודבק"; $t.state.ForeColor = [System.Drawing.Color]::DimGray }
    elseif ($v -cmatch $t.field.looks) { $t.state.Text = "המפתח נקלט"; $t.state.ForeColor = [System.Drawing.Color]::DarkGreen }
    else { $t.state.Text = $t.field.bad; $t.state.ForeColor = [System.Drawing.Color]::Firebrick }
    $save.Enabled = @($inputs | Where-Object { $_.Text.Trim() -cmatch $_.Tag.field.looks }).Count -gt 0
  })
  $inputs += $box
}
$y += 10
$save.Text = "שמירה"; $save.SetBounds(20, $y, 270, 42); $save.Enabled = $false; $save.DialogResult = "OK"
$cancel = New-Object System.Windows.Forms.Button
$cancel.Text = "ביטול"; $cancel.SetBounds(310, $y, 270, 42); $cancel.DialogResult = "Cancel"
$form.Controls.AddRange(@($save, $cancel)); $form.AcceptButton = $save; $form.CancelButton = $cancel
$form.ClientSize = New-Object System.Drawing.Size(600, ($y + 60))
$form.Add_Shown({ $form.Activate(); $inputs[0].Focus() })

if ($form.ShowDialog() -ne "OK") { exit 2 }
$answer = @{}
foreach ($b in $inputs) { if ($b.Text.Trim() -cmatch $b.Tag.field.looks) { $answer[$b.Tag.field.id] = $b.Text.Trim() } }
[Console]::Out.Write(($answer | ConvertTo-Json -Compress))
