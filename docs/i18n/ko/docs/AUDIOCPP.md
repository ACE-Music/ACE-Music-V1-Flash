# 선택형 audio.cpp 백엔드

기본값은 권장 자동 선택입니다. [audio.cpp](https://github.com/0xShug0/audio.cpp)를 설치하면 만들기 화면에서 모델을 작업별로 고를 수 있습니다. 서비스가 유휴 상태일 때 모델을 선택하고 재시작을 확인하세요. 한 번에 한 모델을 불러옵니다.

| 작업 | 예시 | 입력과 설정 |
| --- | --- | --- |
| 음악 | Flash Q4 | 설명, 모델에서 지원하는 가사, 샘플링과 스트리밍 |
| 음성 합성 | Supertonic 3 | 읽을 글, 목소리, 말하기 속도, 추론 단계 |
| 효과음 | MOSS-SoundEffect v2 | 소리 설명, 제외할 소리, 단계, 가이던스, 길이 |

초안은 작업별로 유지하며 라이브러리와 내보내기 기능을 공유합니다. 출력은 48 kHz 스테레오로 변환합니다. 커버, LoRA, 악보 편집, 구간 재생성은 해당 기본 모델을 선택하세요. 전사와 음성 복제는 이 어댑터에서 지원하지 않습니다. [스템 분리](#stem-separation)는 선택한 모델과 별도로 실행됩니다.

## 데스크톱 설정

Apple Silicon에서는 Metal 엔진을, Windows와 Linux에서는 CPU 엔진을 제공합니다. CUDA 호환 빌드는 별도로 설치할 수 있습니다. 앱에 포함된 SHA-256으로 엔진을 검증합니다. 엔진과 가중치에는 별도의 라이선스가 적용됩니다. [모델 패키지와 라이선스](../../../catalog/models.md)

[모델 안내](MODELS.md)에 따라 카드에서 설치하세요. 용량을 알면 합계를 표시하고 나머지는 다운로드를 시작할 때 확인합니다. 실패하면 Hugging Face 접근 권한을 확인하고 다시 시도하세요. 직접 빌드하려면 다음 단계를 따르세요.

## 소스에서 설치

Python 3.11 이상, Git, CMake 3.20 이상, Ninja와 GPU용 C++ 개발 환경이 필요합니다. 프로젝트 루트에서 `--models` 값을 설정에 표시된 모델 폴더로 바꾸세요. NVIDIA에서는 CUDA 개발 도구를 설치하고 `metal`을 `cuda`로 바꾸세요. 모델 라이선스와 [다운로드 크기](../../../../src/tools/audiocpp/catalog.json)를 확인하고 필요한 `--add`만 남기세요.

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --models "$HOME/Downloads/ace_music_weights" --add flash-q4 --add supertonic --add moss-sfx
~~~

설치 도구는 [고정 커밋](https://github.com/0xShug0/audio.cpp/commit/d6a633d1fdc0c5f88f9df385750b305dadf95528)을 빌드하고 모델의 SHA-256을 검사하며 기존 설정을 유지합니다. Flash는 `flash-q8`과 `flash-f16`도 제공합니다. Supertonic은 CPU를 사용합니다. [Flash 패치](../../../../src/tools/audiocpp/natural-duration.patch)는 길이가 비어 있으면 모델이 곡 길이를 계획하고 종료 토큰까지 생성하도록 합니다. 이 기능이 없는 빌드에서는 Flash 길이를 직접 지정해야 합니다. 다른 모델은 각자의 기본값을 사용합니다.

## 업데이트 및 복원

`COMMIT`에 신뢰할 수 있는 업스트림 커밋의 전체 40자 해시를 지정하세요. 빌드 시 외부 코드가 실행됩니다. 앱은 이 엔진을 자동으로 업데이트하지 않습니다.

~~~sh
python3 src/tools/audiocpp/install.py --backend metal --revision "$COMMIT"
~~~

각 버전은 `~/.local/share/acemusic/audiocpp/<앞 12자>`에 별도로 설치됩니다. 설정의 고급 항목에서 추론 백엔드를 **audio.cpp**로 선택하고 **audio.cpp 버전**을 펼치세요. 빌드와 모델을 선택한 후 저장하고 서비스를 다시 시작하세요. 권장 버전으로 복원하려면 `d6a633d1fdc0`를 선택하세요. 같은 커밋으로 다른 구성을 만들려면 `--build-id`를 지정하세요. 선택한 빌드는 모델, 장치, `/v1/models?include_params=true`와 생성 API를 지원해야 합니다. 표시되는 설정은 버전에 따라 달라집니다.

## 호환 모델 추가

모델 폴더에 `audio.cpp/<id>.json`을 만드세요. ID에는 영문자, 숫자, 하이픈, 밑줄을 1~64자 사용합니다. GGUF 파일이나 모델 폴더를 설정 파일 기준 상대 경로 또는 절대 경로로 지정하세요. 빌드할 때 `--families`에 업스트림 모델 계열 ID를 쉼표로 구분해 지정할 수 있습니다.

~~~json
{
  "family": "moss_soundeffect",
  "kind": "sfx",
  "backend": "metal",
  "path": "moss-soundeffect-v2-q8_0.gguf"
}
~~~

`kind`에는 `music`, `tts`, `sfx`, `sep`([스템 분리](#stem-separation)) 중 하나를, `mode`에는 `offline`(기본값) 또는 `streaming`을 사용합니다. 여러 작업을 지원하는 모델은 작업별로 설정을 만드세요. 텍스트 입력으로 오디오를 생성하는 모델만 지원합니다. 화면에는 검증된 설정만 표시하며 고유한 입력 형식에는 별도 구현이 필요합니다.

<a id="stem-separation"></a>

## 스템 분리

분리 모델은 라이브러리의 곡(생성한 곡 또는 업로드한 곡)을 스템으로 나눕니다. 생성 모델을 대체하지는 않습니다. 서비스는 곡마다 분리 설정으로 전용 audio.cpp 서버를 시작하고, 모델의 입력 샘플 레이트로 곡을 보낸 뒤, 스템을 받으면 서버를 중지합니다. 스템은 48 kHz 스테레오 24-bit FLAC으로 곡과 함께 보관됩니다. 페이지의 [스튜디오](APP.md#the-studio)에서 열거나 `acemusic separate SONG -o DIR`을 사용하세요.

| `--add` | 모델 계열 | 스템 | 다운로드 | 라이선스 |
| --- | --- | --- | --- | --- |
| `htdemucs` | `htdemucs` | 드럼, 베이스, 기타 음원, 보컬 | 62 MB | MIT |
| `htdemucs-6s` | `htdemucs_6stems` | 위의 네 가지와 기타, 피아노 | 42 MB | MIT |
| `bs-roformer-sw` | `bs_roformer` | 베이스, 드럼, 기타 음원, 보컬, 기타, 피아노 | 188 MB | 불명확: 체크포인트 게시자가 밝히지 않음 |
| `bs-roformer` | `bs_roformer` | 보컬과 반주 | 173 MB | GGUF 저장소 표기로는 Apache-2.0, 출처는 문서화되지 않음 |
| `mel-roformer` | `mel_band_roformer` | 체크포인트 정의에 따름 | 252 MB | MIT |
| `dbs` | `dbs` | 음악, 효과음, 말소리(영화와 영상 사운드트랙용) | 19 MB | Apache-2.0 |

페이지와 명령은 모델을 고르는 곳에서 각 라이선스를 표시합니다. Apple M5 Max(48 GB, Metal, 고정 빌드, Q8 가중치)에서 172초 곡으로 측정한 결과, HTDemucs는 7.8초, 최대 메모리 2.0 GB였고 BS-RoFormer-SW는 34.7초, 4.0 GB였습니다. 240초 곡에서는 각각 10.9초와 51.4초가 걸렸습니다. 실제로 실행한 모델은 이 두 가지뿐이며, 나머지는 패키지 정보를 옮긴 것입니다.

분리 설정은 `kind`가 `sep`이며, 선택 항목인 `sample_rate`는 모델이 읽는 샘플 레이트입니다(기본값 44100). `sep` 작업을 지원하는 audio.cpp 모델 계열이라면 앞으로 나올 계열을 포함해 같은 방식으로 사용할 수 있습니다. 설정을 만들면 스튜디오의 모델 목록에 나타납니다. 선택 항목인 `license` 문자열은 모델 옆에 표시되며, 없으면 앱이 아는 경우 해당 모델 계열의 라이선스를 표시합니다. 분리 설정은 생성 모델로 제공되지 않습니다.

최고 레벨이 풀 스케일을 넘는 스템은 모두 같은 낮은 레벨로 저장하고 그 값을 `scale`로 기록합니다. `1 / scale`을 곱하면 스템의 합이 다시 원곡이 됩니다. 172초 곡에서 스템 합과 믹스의 SNR은 31.2 dB(HTDemucs), 31.5 dB(BS-RoFormer-SW)였으며, 차이는 모델 자체의 잔차입니다.

## CLI와 API

~~~sh
acemusic serve --models "$HOME/Downloads/ace_music_weights" --audiocpp flash-q4
~~~

`--audiocpp-version ID`로 빌드를 선택합니다. 시작 옵션으로 모델을 지정하면 화면에서 전환할 수 없습니다. `ACEMUSIC_AUDIOCPP_SERVER`에 신뢰하는 실행 파일의 절대 경로를 지정하면 해당 버전이 우선합니다. `GET /api/info`의 `audio_kind`와 `audiocpp_fields`로 지원 기능을 확인하세요. `moss-sfx` 실행 중 `POST /api/sessions`에 보낼 예시입니다.

~~~json
{"caption":"Rain on a wooden roof","audiocpp_options":{"num_steps":100,"negative_prompt":"voices"}}
~~~

서비스가 전용 자식 프로세스를 관리합니다. 스트리밍 설정에서는 재생을 꺼도 데이터를 나누어 받습니다. 일시 정지하면 자식 프로세스가 종료됩니다. 재개할 때 같은 시드로 다시 계산한 뒤 기존 샘플이 일치할 때만 이어 씁니다. 결과가 달라지면 새로 생성하세요.
