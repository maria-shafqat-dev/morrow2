$root = $PSScriptRoot
Start-Process cmd.exe -ArgumentList "/k cd /d `"$root\backend`" && .venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000"
Start-Sleep -Seconds 3
Start-Process cmd.exe -ArgumentList "/k cd /d `"$root\frontend`" && npm run dev"
Write-Host "Both servers starting..."
