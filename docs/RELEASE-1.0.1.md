# Omsi-Hub-Reborn 1.0.1

The next Reborn release for Windows x64 and Linux x64, continuing the offline company experience.

## New features

- Rare, permanent bus fires in company simulation. Burnt vehicles retain a persistent damaged appearance at the depot; keep them as parts donors, recover usable parts, or send them for scrap. They cannot return to service.
- External openOMSI company AI incident integration: Reborn uses observed mileage and exact fleet bindings to withdraw the affected bus and notify the driver. **The official plugin API does not expose flames or smoke**, so no 3D fire effects are included.
- Depot 3D construction catalogue: straight (parallel) or diagonal parking options; named zones; asphalt, concrete and gravel; dedicated parts-donor parking; building variants and construction previews.
- Edit parking and building positions and rotations, and rearrange buses in the depot. Original lightweight vehicle models remain in use.
- First-person depot exploration on foot: mouse look, WASD, sprint, obstacle collision, bus inspection, return to entrance and overhead view.
- Extended European Portuguese localisation and improvements to depot pointer, interaction and rendering.
- Update discovery restricted to this Reborn repository and exact compatible releases. Automatic installation remains disabled without a trusted signing key; downloads are manual.

## Instalação / Installation

Windows 10/11 x64: choose the setup EXE, portable ZIP or standalone launcher EXE. Linux x64: choose AppImage, DEB or RPM. No macOS build. Back up your existing company saves before upgrading. Keep your original OMSI 2 and separately installed openOMSI; 0.3.62 or newer is recommended for the experimental company traffic plugin. The original game, bus/map assets and independent runtime are not distributed. Windows packages are not digitally signed. This release has automated checks but not comprehensive hands-on gameplay validation on every platform.

## Português (Portugal)

- Incêndios raros e permanentes nos autocarros da empresa, com texturas de queimado persistentes, aproveitamento de peças ou abate. Os veículos destruídos ficam indisponíveis para serviço.
- Integração experimental com a IA do OpenOMSI: o autocarro afetado é retirado e o motorista recebe um aviso. Sem efeitos de chamas/fumo 3D, devido à limitação da API oficial.
- Catálogo de construção da recolha 3D com parques retos (paralelos) ou diagonais, superfícies, zonas identificadas, estacionamento para peças, variantes de edifícios e pré-visualização.
- Edição de posições e rotações e movimentação dos veículos; utilização dos modelos 3D clássicos.
- Vista na primeira pessoa para explorar a recolha a pé, com rato, WASD, corrida, colisões, inspeção dos veículos e regresso à entrada.
- Traduções PT-PT adicionais, correções de interação 3D e atualização manual através das releases do Reborn.
- Instaladores para Windows e Linux x64. Faz uma cópia de segurança das tuas empresas antes de atualizar. As traduções podem ainda conter textos em inglês.

SHA256SUMS.txt contains package checksums; BUILD-COMMIT.txt identifies the exact source commit. Report reproducible problems in [Issues](https://github.com/pickamitobots/Omsi-Hub-Reborn/issues).

Original copyright, licence and third-party notices preserved. Thank you to Luc for the original project and for permitting the continuation.
