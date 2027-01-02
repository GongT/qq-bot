#!/usr/bin/env -S dotenv run -f .env.vars -q -- pwsh

Set-StrictMode -Version latest
$ErrorActionPreference = 'Stop'

$IMAGE = '/tmp/img.png'

if (-not (Test-Path -LiteralPath $IMAGE -PathType Leaf)) {
	throw "示例图片不存在: $IMAGE"
}
if (-not $env:CF_DOMAIN -or -not $env:HTTP_PSK) {
	throw '需要设置 CF_DOMAIN 和 HTTP_PSK 环境变量'
}

$baseUrl = "https://$($env:CF_DOMAIN)"
$headers = @{ Authorization = "Bearer $($env:HTTP_PSK)" }
$imageFile = Get-Item -LiteralPath $IMAGE
$client = [System.Net.Http.HttpClient]::new()
$stream = [System.IO.MemoryStream]::new()
try {
	$boundary = "----qqbot-$([Guid]::NewGuid().ToString('N'))"
	$encoding = [System.Text.Encoding]::UTF8
	$prefix = "--$boundary`r`nContent-Disposition: form-data; name=`"file`"; filename=`"$($imageFile.Name)`"`r`nContent-Type: image/png`r`n`r`n"
	$prefixBytes = $encoding.GetBytes($prefix)
	$stream.Write($prefixBytes, 0, $prefixBytes.Length)
	$imageBytes = [System.IO.File]::ReadAllBytes($IMAGE)
	$stream.Write($imageBytes, 0, $imageBytes.Length)
	$suffix = "`r`n--$boundary`r`nContent-Disposition: form-data; name=`"filename`"`r`n`r`n$($imageFile.Name)`r`n--$boundary`r`nContent-Disposition: form-data; name=`"contentType`"`r`n`r`nimage/png`r`n--$boundary--`r`n"
	$suffixBytes = $encoding.GetBytes($suffix)
	$stream.Write($suffixBytes, 0, $suffixBytes.Length)

	$request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Post, "$baseUrl/api/media")
	$request.Headers.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $env:HTTP_PSK)
	$request.Content = [System.Net.Http.ByteArrayContent]::new($stream.ToArray())
	$request.Content.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse("multipart/form-data; boundary=$boundary")
	$response = $client.SendAsync($request).GetAwaiter().GetResult()
	$uploadResponse = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
	if (-not $response.IsSuccessStatusCode) {
		throw "上传图片失败 (HTTP $([int]$response.StatusCode)): $uploadResponse"
	}
	$upload = $uploadResponse | ConvertFrom-Json
}
finally {
	$stream.Dispose()
	$client.Dispose()
}

write-host $upload.data

$body = @{
	kind = 'user'
	media = @{ mediaId = $upload.data.id }
} | ConvertTo-Json -Depth 4

$result = Invoke-RestMethod -Method Post -Uri "$baseUrl/api/send" -Headers $headers -ContentType 'application/json' -Body $body
$result | ConvertTo-Json -Depth 10
