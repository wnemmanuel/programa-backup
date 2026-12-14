* Llamar desde la opcion de menu: DO integracion-foxpro
* Ajustar esta ruta a la carpeta donde se distribuya ZoeBackup.exe.
LOCAL lcExe, lnResultado
lcExe = "C:\Programas_optimun\Zoe\Herramientas\ZoeBackup.exe"

IF !FILE(lcExe)
    MESSAGEBOX("No se encontro Zoe Backup en: " + lcExe, 16, "Copia de seguridad")
    RETURN
ENDIF

DECLARE INTEGER ShellExecute IN shell32.dll ;
    INTEGER hwnd, STRING lpOperation, STRING lpFile, ;
    STRING lpParameters, STRING lpDirectory, INTEGER nShowCmd

lnResultado = ShellExecute(0, "open", lcExe, "", JUSTPATH(lcExe), 1)
IF lnResultado <= 32
    MESSAGEBOX("No se pudo abrir Zoe Backup. Codigo: " + TRANSFORM(lnResultado), ;
        16, "Copia de seguridad")
ENDIF

* ShellExecute inicia el programa y retorna inmediatamente.
* No cerrar tablas automaticamente aqui: realizarlo mediante el flujo
* de la aplicacion y coordinar tambien los demas usuarios de la red.
