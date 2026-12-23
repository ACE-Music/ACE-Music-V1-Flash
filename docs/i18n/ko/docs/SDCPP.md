# sd.cpp로 이미지 모델 쓰기

[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp)는 곡의 [아트워크](APP.md#artwork)와 뮤직비디오 그림을 이 컴퓨터에서 그립니다. 선택 사항이며 [audio.cpp 백엔드](AUDIOCPP.md)와 같은 방식입니다. 모델은 같은 라이브러리에 있고, 여러 버전을 나란히 둘 수 있으며, 직접 하지 않으면 업데이트되지 않습니다.

## 모델 고르기

데스크톱 앱에서 **모델 파일**을 열고 용도로 **그림**을 고르세요. 이미지 모델 39종이 64가지 크기로 있으며, 검색, 기능, 라이선스, 크기, 인기, 공개일은 audio.cpp 모델과 똑같이 쓸 수 있습니다. 브라우저에서는 **아트워크 변경**에 같은 모델이 나옵니다. 터미널에서는 다음과 같습니다.

~~~sh
acemusic picture --list
acemusic picture --install flux2-klein
~~~

첫 모델을 받을 때 권장 엔진도 함께 설치됩니다. 모든 파일은 리비전이 고정되어 있고 SHA-256으로 검증합니다. 여러 모델이 함께 쓰는 텍스트 인코더와 디코더는 모델 폴더의 `sd.cpp/`에 한 번만 저장합니다. Hugging Face에서 약관에 동의해야 하는 모델은 공개 사본에서 받지만 원래 라이선스가 그대로 적용됩니다. 그림을 상업적으로 쓸 수 있는지는 각 카드에 표시됩니다.

<a id="update-or-roll-back"></a>

## 업데이트와 되돌리기

ACE Music은 이 모델들과 함께 시험한 엔진 버전 하나를 권장합니다. 다른 버전을 쓰려면 **설정 → 고급 → sd.cpp 버전**에서 **새 버전 확인**을 누르거나 터미널에서 실행하세요.

~~~sh
acemusic picture --engines                       # installed and newest published versions
acemusic picture --engine master-1288-addada6    # install it if needed, then draw with it
~~~

새 버전은 GitHub의 공식 릴리스이며 GitHub가 공개한 SHA-256으로 검증합니다. `~/.local/share/acemusic/sdcpp/`에 다른 버전과 나란히 설치되고, 선택해야 사용됩니다. 되돌리려면 이전 버전을 선택하세요. 앱은 요청할 때만 새 버전을 찾습니다.

직접 빌드한 것도 쓸 수 있습니다. `sd-cli`와 라이브러리가 든 폴더를 이 위치에 두면 목록에 나옵니다. `ACEMUSIC_SD_CLI=/path/to/sd-cli`를 설정하면 목록 대신 그 프로그램만 씁니다.

## 내 모델 추가하기

sd.cpp로 그릴 수 있는 모델이면 추가할 수 있습니다. 가중치를 모델 폴더의 `sd.cpp/`에 넣고 옆에 레시피를 두세요.

~~~json
{"name": "My style", "files": {"diffusion-model": "my-flux2.gguf", "llm": "Qwen3-4B-Q4_K_M.gguf", "vae": "flux2-vae.safetensors"}, "steps": 4, "cfg": 1}
~~~

`my-style.json`으로 저장하면 **아트워크 변경**과 `acemusic picture --list`에 `my-style`이 나옵니다. `files`에는 sd.cpp가 각 부분을 부르는 이름을 씁니다. 파일 하나로 된 모델은 `model`, 그 밖에는 `diffusion-model`에 `llm`, `vae`, `clip_l`, `clip_g`, `t5xxl`, `tokenizer`, `llm_vision`을 더합니다. 선택 항목은 `license`, `side`(작은 그림용 모델은 512), 그리고 `options`(`sampling-method`, `scheduler`, `sigmas`, `flow-shift`, `guidance`, `extra-sample-args`)입니다.

## 카탈로그

`src/tools/sdcpp/families.json`에 모델 계열, 라이선스, 설정이 있습니다. 이 파일을 바꾸거나 더 새로운 엔진을 쓰려면 실행하세요.

~~~sh
python3 src/tools/sdcpp/write_catalog.py --engine master-1282-96eeca1
~~~

Hugging Face와 GitHub에서 크기, 체크섬, 좋아요 수, 날짜를 가져와 프로그램에 포함되는 카탈로그를 씁니다.
