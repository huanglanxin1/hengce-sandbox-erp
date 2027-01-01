$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$async=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Read-Operation($op,$type){ $task=$async.MakeGenericMethod($type).Invoke($null,@($op)); $task.GetAwaiter().GetResult() }
$ms=[IO.MemoryStream]::new()
[Console]::OpenStandardInput().CopyTo($ms)
$ms.Position=0
$stream=[IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
$decoder=Read-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bmp=Read-Operation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$result=Read-Operation ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
$words=foreach($line in $result.Lines){foreach($w in $line.Words){$rect=$w.BoundingRect; [pscustomobject]@{x=$rect.X;w=$rect.Width;y=$rect.Y+$rect.Height/2;h=$rect.Height;t=$w.Text}}}
$rows=@()
foreach($word in ($words | Sort-Object y)){
 if($rows.Count -eq 0 -or $word.y-$rows[-1].y -gt $word.h*0.62){$rows+= [pscustomobject]@{y=$word.y;items=@()}}
 $rows[-1].items+=$word
}
foreach($row in $rows){
 $prev=$null
 $str=''
 foreach($word in ($row.items|Sort-Object x)){
  if($null -ne $prev -and ($word.x-$prev.x-$prev.w) -gt $word.h*0.43){$str+=' '}
  $str+=$word.t
  $prev=$word
 }
 $str
}
