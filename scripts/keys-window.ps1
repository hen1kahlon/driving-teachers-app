# A normal window for pasting keys. Started by setup-keys.ts, which says what to ask for (KEYS_WINDOW, no secrets
# in it), reads the answer and saves it. The keys go only to that program: not shown, not written to a file, not logged.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$ask = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:KEYS_WINDOW)) | ConvertFrom-Json

$grey = [System.Drawing.Color]::DimGray; $red = [System.Drawing.Color]::Firebrick; $green = [System.Drawing.Color]::DarkGreen
$bold = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Bold)
$form = New-Object System.Windows.Forms.Form
$form.Text = $ask.title
$form.RightToLeft = "Yes"; $form.RightToLeftLayout = $true
$form.Font = New-Object System.Drawing.Font("Segoe UI", 10)
$form.StartPosition = "Manual"; $form.TopMost = $true
$form.FormBorderStyle = "FixedDialog"; $form.MaximizeBox = $false; $form.MinimizeBox = $false
$y = 14

function Add-Text([string]$text, [int]$x, [int]$width, [int]$height, $color) {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = $text; $l.SetBounds($x, $script:y, $width, $height)
  if ($color) { $l.ForeColor = $color }
  $form.Controls.Add($l)
  return $l
}
function Test-Group($g) {
  foreach ($f in $g.fields) { if (-not ($inputs | Where-Object { $_.Tag.field.name -eq $f.name -and $_.Text.Trim() -cmatch $f.looks })) { return $false } }
  return $true
}

[void](Add-Text $ask.intro 20 660 44 $null); $y += 46
if ($ask.message) { [void](Add-Text $ask.message 20 660 24 $red); $y += 26 }

$save = New-Object System.Windows.Forms.Button
$inputs = @()
foreach ($g in $ask.groups) {
  $title = Add-Text $g.title 20 500 24 $null
  $title.Font = $bold
  $open = New-Object System.Windows.Forms.Button
  $open.Text = "פתיחת הדף"; $open.SetBounds(540, $y, 140, 30); $open.Tag = $g.page
  $open.Add_Click({ Start-Process $this.Tag })
  $form.Controls.Add($open); $y += 25
  [void](Add-Text $g.hint 20 510 22 $grey); $y += 26
  foreach ($f in $g.fields) {
    [void](Add-Text $f.label 20 130 24 $null)
    $box = New-Object System.Windows.Forms.TextBox
    $box.SetBounds(155, ($y - 2), 330, 28); $box.UseSystemPasswordChar = [bool]$f.secret; $box.RightToLeft = "No"; $box.AccessibleName = "$($g.title), $($f.label)"
    $form.Controls.Add($box)
    $state = Add-Text "עוד לא הודבק" 495 190 24 $grey
    $box.Tag = @{ field = $f; state = $state }
    $box.Add_TextChanged({
      $v = $this.Text.Trim(); $t = $this.Tag
      if (-not $v) { $t.state.Text = "עוד לא הודבק"; $t.state.ForeColor = $grey }
      elseif ($v -cmatch $t.field.looks) { $t.state.Text = "נקלט"; $t.state.ForeColor = $green }
      else { $t.state.Text = "לא מתאים לשדה הזה"; $t.state.ForeColor = $red }
      # A half-filled service is not saved, so the button waits for one that is whole.
      $save.Enabled = @($ask.groups | Where-Object { Test-Group $_ }).Count -gt 0
    })
    $inputs += $box; $y += 31
  }
  $y += 8
}
$y += 4
$save.Text = "שמירה"; $save.SetBounds(20, $y, 320, 40); $save.Enabled = $false; $save.DialogResult = "OK"
$cancel = New-Object System.Windows.Forms.Button
$cancel.Text = "ביטול"; $cancel.SetBounds(360, $y, 320, 40); $cancel.DialogResult = "Cancel"
$form.Controls.AddRange(@($save, $cancel)); $form.AcceptButton = $save; $form.CancelButton = $cancel
$form.ClientSize = New-Object System.Drawing.Size(700, ($y + 54))
foreach ($b in $inputs) { if ($b.Tag.field.known) { $b.Text = $b.Tag.field.known } }
# The main screen, also when the program that started this is on another one.
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Location = New-Object System.Drawing.Point(($area.X + [int](($area.Width - $form.Width) / 2)), ($area.Y + [Math]::Max(0, [int](($area.Height - $form.Height) / 2))))
$form.Add_Shown({ $form.Activate(); $first = $inputs | Where-Object { -not $_.Text } | Select-Object -First 1; if ($first) { [void]$first.Focus() } })

if ($form.ShowDialog() -ne "OK") { exit 2 }
$answer = @{}
foreach ($g in $ask.groups) { if (Test-Group $g) { foreach ($b in $inputs) { if ($g.fields.name -contains $b.Tag.field.name) { $answer[$b.Tag.field.name] = $b.Text.Trim() } } } }
[Console]::Out.Write(($answer | ConvertTo-Json -Compress))
