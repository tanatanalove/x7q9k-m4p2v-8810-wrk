$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Sdk = "$env:LOCALAPPDATA\Android\Sdk"
$BuildTools = "$Sdk\build-tools\36.0.0"
$AndroidJar = "$Sdk\platforms\android-35\android.jar"

if (-not (Test-Path $AndroidJar)) {
    $AndroidJar = "$Sdk\platforms\android-34\android.jar"
}

$AAPT = "$BuildTools\aapt.exe"
$DX = "$BuildTools\d8.bat"
$APKSIGNER = "$BuildTools\apksigner.bat"
$ZIPALIGN = "$BuildTools\zipalign.exe"

$JavaHome = $env:JAVA_HOME
if (-not $JavaHome -or -not (Test-Path "$JavaHome\bin\javac.exe")) {
    if (Test-Path "C:\Program Files\Android\Android Studio\jbr\bin\javac.exe") {
        $JavaHome = "C:\Program Files\Android\Android Studio\jbr"
    } else {
        $JavaHome = "C:\Program Files\Microsoft\jdk-17.0.12.7-hotspot"
    }
}
$Javac = "$JavaHome\bin\javac.exe"
$Jar = "$JavaHome\bin\jar.exe"

$Src = "$Root\src\main\java"
$Res = "$Root\res"
$Manifest = "$Root\AndroidManifest.xml"
$Build = "$Root\build"

if (Test-Path $Build) { Remove-Item -Recurse -Force $Build }
New-Item -ItemType Directory -Path "$Build\gen", "$Build\obj", "$Build\dex" | Out-Null

Write-Host "[1/5] Compiling Android resources..."
& $AAPT package -f -m -J "$Build\gen" -M $Manifest -S $Res -I $AndroidJar

Write-Host "[2/5] Compiling Java sources..."
$JavaFiles = Get-ChildItem -Path $Src -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName
$GenFiles = Get-ChildItem -Path "$Build\gen" -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName
$AllFiles = $JavaFiles + $GenFiles

& $Javac -source 8 -target 8 -bootclasspath $AndroidJar -d "$Build\obj" $AllFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "[3/5] Converting classes to DEX..."
$ClassFiles = Get-ChildItem -Path "$Build\obj" -Recurse -Filter "*.class" | Select-Object -ExpandProperty FullName
& $DX --output "$Build\dex" $ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

Write-Host "[4/5] Packaging APK..."
& $AAPT package -f -F "$Build\unsigned.apk" -M $Manifest -S $Res -I $AndroidJar

Set-Location "$Build\dex"
& $Jar uf "..\unsigned.apk" classes.dex
Set-Location $Root

Write-Host "[5/5] Aligning and signing APK..."
$AlignedApk = "$Build\aligned.apk"
$FinalApk = "$Build\AdSkip.apk"

& $ZIPALIGN -f 4 "$Build\unsigned.apk" $AlignedApk

$Keytool = "$JavaHome\bin\keytool.exe"
if (-not (Test-Path $Keytool)) { $Keytool = "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" }
if (-not (Test-Path $Keytool)) { $Keytool = "keytool" }

$KeyStore = "$Root\debug.keystore"
if (-not (Test-Path $KeyStore)) {
    & $Keytool -genkeypair -keystore $KeyStore -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -storepass android -keypass android -dname "CN=Android Debug,O=Android,C=US" | Out-Null
}

& $APKSIGNER sign --ks $KeyStore --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out $FinalApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

Write-Host "Built APK: $FinalApk"
Get-Item $FinalApk | Select-Object Name, Length
