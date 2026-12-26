# MOD Plugin Builder

The two recipes build JT Bass MIDI CV and Helm Bass independently from the v1.2.0 tag. The source includes the MOD metadata, panels, images and Default presets. Each directory can be copied into plugins/package in a bootstrapped [MOD Plugin Builder](https://github.com/mod-audio/mod-plugin-builder) checkout.

```sh
./build moddwarf jt-bass-cv
./validate moddwarf jt-bass-cv
./build moddwarf helm-bass
./validate moddwarf helm-bass
```

Use the [plug-in page](https://awkinnunen.github.io/audio-plugins/#helm) for the MOD Cloud Builder installation links. The GitHub USB installer targets Dwarf.
