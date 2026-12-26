# Fedora next to Windows

MK never touches Windows' partition. It also never edits `/etc/default/grub`. One script can add a kernel
argument through `grubby`: `setup-legion.sh`, only on a Legion whose screen has no brightness control at all.
`setup-hibernate.sh`, which you run yourself, adds the two that hibernation needs.

## Before you install Fedora

1. Back up. Then, in Windows, save your **BitLocker recovery key** (account.microsoft.com/devices/recoverykey).
   Changing Secure Boot or the boot order can make Windows ask for it once.
2. Turn off **Fast Startup** (Control Panel › Power Options › Choose what the power buttons do). With it
   on, Windows doesn't really shut down, and its disk stays locked to Fedora.
3. Shrink Windows from Windows itself (`diskmgmt.msc`), 60 GB or more, and leave the space empty.
4. In Fedora's installer, choose to use the free space, and tick **encryption**. It can't be added later
   without reinstalling ([why it matters](SECURITY.md#disk-encryption)).

## Starting the right system

- Fedora's menu lists Windows. If it doesn't: `sudo grub2-mkconfig -o /boot/grub2/grub.cfg` looks for it again.
- A big Windows update can put Windows first. Nothing is lost: open the firmware's boot menu (`F12` on
  Lenovo), start Fedora, and put it first again in the firmware settings.

## The clock is wrong by a few hours

Windows keeps local time in the hardware clock, Fedora keeps UTC. Change Windows, in an administrator's Terminal:

```bat
reg add HKLM\SYSTEM\CurrentControlSet\Control\TimeZoneInformation /v RealTimeIsUniversal /t REG_DWORD /d 1 /f
```

Undo: the same path with `reg delete … /v RealTimeIsUniversal /f`.

## Secure Boot

Leave it on. Two things depend on it:

- **NVIDIA's driver** is built on your computer and signed with a key made there. Setup prints the
  `mokutil --import` command; at the next start choose *Enroll MOK* and type the password you picked.
- **Hibernation** doesn't work while Secure Boot is on, because the kernel refuses it. MK's Hibernate
  buttons sleep instead and say so. `mk doctor power` shows where you stand.

## Shared hardware

- **Fingerprint reader:** it remembers fingers itself. Setting up Windows Hello can wipe the ones Fedora
  enrolled. Use different fingers, and `mk fingerprint` to enroll again.
- **Battery conservation** and **Fn Lock** are kept by the laptop, so they carry over between the two.
- **Files:** open the Windows partition from Files. If it's read-only, Windows was hibernated or Fast
  Startup is still on.
