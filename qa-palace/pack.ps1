Add-Type -AssemblyName System.Drawing
$src=[Drawing.Image]::FromFile("$PWD/source.jpg")
foreach($n in 128,512){
 $bmp=[Drawing.Bitmap]::new($n,$n)
 $g=[Drawing.Graphics]::FromImage($bmp)
 $g.InterpolationMode='HighQualityBicubic'
 $a=[Drawing.Imaging.ImageAttributes]::new()
 $a.SetWrapMode('TileFlipXY')
 $m=[Drawing.Imaging.ColorMatrix]::new()
 foreach($j in 0,1,2){$m[0,$j]=.54;$m[1,$j]=1.08;$m[2,$j]=.18;$m[4,$j]=-.30}
 $a.SetColorMatrix($m)
 $g.DrawImage($src,[Drawing.Rectangle]::new(0,0,$n,$n),0,0,$src.Width,$src.Height,[Drawing.GraphicsUnit]::Pixel,$a)
 $bmp.Save("$PWD/assets/palace/vein-$n.jpg",[Drawing.Imaging.ImageFormat]::Jpeg)
 $g.Dispose();$bmp.Dispose();$a.Dispose()
}
$src.Dispose()
