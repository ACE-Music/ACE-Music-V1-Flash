# Adapted for inference from ACE-Step 74121a5 (Apache-2.0). See LICENSE.txt.
"""The vocoder of ACE-Step 1.0 (https://github.com/ace-step/ACE-Step): a mel becomes a waveform."""

import torch
import torch.nn.functional as F
from torch import nn
from torch.nn.utils import weight_norm

from diffusers.configuration_utils import ConfigMixin, register_to_config
from diffusers.models.modeling_utils import ModelMixin


class ChannelNorm(nn.Module):
    """A LayerNorm over the channels of batch, channels and time."""

    def __init__(self, channels):
        super().__init__()
        self.weight = nn.Parameter(torch.ones(channels))
        self.bias = nn.Parameter(torch.zeros(channels))

    def forward(self, x):
        mean = x.mean(1, keepdim=True)
        spread = (x - mean).pow(2).mean(1, keepdim=True)
        return self.weight[:, None] * ((x - mean) / torch.sqrt(spread + 1e-6)) + self.bias[:, None]


class ConvNeXtBlock(nn.Module):
    def __init__(self, dim, kernel):
        super().__init__()
        self.dwconv = nn.Conv1d(dim, dim, kernel_size=kernel, padding=(kernel - 1) // 2, groups=dim)
        self.norm = nn.LayerNorm(dim, eps=1e-6)
        self.pwconv1 = nn.Linear(dim, 4 * dim)
        self.pwconv2 = nn.Linear(4 * dim, dim)
        self.gamma = nn.Parameter(torch.ones(dim))

    def forward(self, x):
        y = self.norm(self.dwconv(x).transpose(1, 2))
        y = self.gamma * self.pwconv2(F.gelu(self.pwconv1(y)))
        return x + y.transpose(1, 2)


class Encoder(nn.Module):
    def __init__(self, channels, depths, dims, kernel):
        super().__init__()
        stem = nn.Conv1d(channels, dims[0], kernel_size=7, padding=3, padding_mode="replicate")
        self.channel_layers = nn.ModuleList([nn.Sequential(stem, ChannelNorm(dims[0]))])
        for before, after in zip(dims, dims[1:]):
            self.channel_layers.append(nn.Sequential(ChannelNorm(before), nn.Conv1d(before, after, kernel_size=1)))
        self.stages = nn.ModuleList(
            nn.Sequential(*(ConvNeXtBlock(dim, kernel) for _ in range(depth))) for dim, depth in zip(dims, depths)
        )
        self.norm = ChannelNorm(dims[-1])

    def forward(self, x):
        for channel_layer, stage in zip(self.channel_layers, self.stages):
            x = stage(channel_layer(x))
        return self.norm(x)


def convolution(before, after, kernel, dilation=1):
    padding = (kernel - 1) * dilation // 2
    return weight_norm(nn.Conv1d(before, after, kernel, dilation=dilation, padding=padding))


class ResBlock(nn.Module):
    def __init__(self, channels, kernel, dilations):
        super().__init__()
        self.convs1 = nn.ModuleList(convolution(channels, channels, kernel, dilation) for dilation in dilations)
        self.convs2 = nn.ModuleList(convolution(channels, channels, kernel) for _ in dilations)

    def forward(self, x):
        for first, second in zip(self.convs1, self.convs2):
            x = second(F.silu(first(F.silu(x)))) + x
        return x


class Generator(nn.Module):
    def __init__(self, channels, width, rates, kernels, block_kernels, block_dilations, first, last):
        super().__init__()
        self.conv_pre = convolution(channels, width, first)
        self.ups, self.resblocks = nn.ModuleList(), nn.ModuleList()
        self.blocks = len(block_kernels)
        for rate, kernel in zip(rates, kernels):
            up = nn.ConvTranspose1d(width, width // 2, kernel, rate, padding=(kernel - rate) // 2)
            self.ups.append(weight_norm(up))
            width //= 2
            self.resblocks.extend(ResBlock(width, *block) for block in zip(block_kernels, block_dilations))
        self.conv_post = convolution(width, 1, last)

    def forward(self, x):
        x = self.conv_pre(x)
        for i, up in enumerate(self.ups):
            x = up(F.silu(x, inplace=True))
            x = sum(block(x) for block in self.resblocks[i * self.blocks : (i + 1) * self.blocks]) / self.blocks
        return torch.tanh(self.conv_post(F.silu(x, inplace=True)))


class ADaMoSHiFiGANV1(ModelMixin, ConfigMixin):
    _keys_to_ignore_on_load_unexpected = [r"^mel_transform\."]

    @register_to_config
    def __init__(
        self,
        input_channels=128,
        depths=(3, 3, 9, 3),
        dims=(128, 256, 384, 512),
        kernel_sizes=(7,),
        upsample_rates=(4, 4, 2, 2, 2, 2, 2),
        upsample_kernel_sizes=(8, 8, 4, 4, 4, 4, 4),
        resblock_kernel_sizes=(3, 7, 11, 13),
        resblock_dilation_sizes=((1, 3, 5),) * 4,
        num_mels=512,
        upsample_initial_channel=1024,
        pre_conv_kernel_size=13,
        post_conv_kernel_size=13,
        # Of the training and of making a mel.
        use_template=False,
        drop_path_rate=0.0,
        sampling_rate=44100,
        n_fft=2048,
        win_length=2048,
        hop_length=512,
        f_min=40,
        f_max=16000,
        n_mels=128,
    ):
        super().__init__()
        (kernel,) = kernel_sizes
        self.backbone = Encoder(input_channels, depths, dims, kernel)
        self.head = Generator(
            num_mels, upsample_initial_channel, upsample_rates, upsample_kernel_sizes, resblock_kernel_sizes,
            resblock_dilation_sizes, pre_conv_kernel_size, post_conv_kernel_size,
        )

    def decode(self, mel):
        return self.head(self.backbone(mel))
