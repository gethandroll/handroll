// The 1,409 hidden words, in the order of their days from rules.js's FIRST. Every one is a word that nearly any adult who
// reads English knows, spelled the same in Britain and America. They were picked by eye from the six-letter words of
// SCOWL 2020.12.07's lists 10, 20 and 35, its commonest, that American and British spelling share (Copyright 2000-2018 by
// Kevin Atkinson; its terms are in accepted.js). Plurals in -s, pasts in -ed, comparatives, names, and what is cruel or rude
// were left out, and what has a second spelling or belongs to one country. The spellings were checked against VarCon, the list of
// spelling differences by the same author.
//
// The order was drawn from a seed. Neighbouring days never start with the same letter, end with the same two, share more
// than one letter in its place or more than three in all; words a single letter apart, such as "packet" and "pocket", are more
// than two weeks apart, and words that begin alike, such as "cuddle" and "cuddly", are
// at least 120 days apart. A test in Handroll's repository checks this.
//
// Each word is its place in accepted.js, mixed with a running number and written as three characters, so that nobody who
// opens this file reads tomorrow's word. It is no lock: the page has to be able to read it.
import { ACCEPTED } from './accepted.js';

const DAYS =
  'Ox2DjSbq-nyso51oMnxL9ZiAqw06_uFQuczPEOvFXMaPNrYFC4x2i86ibRlrsKzR4rQX1DL3qvpjfXuKqDnsK-wj-HLipMpDWctK19k72vso1GAv-1AwQUHW-RI0JShcDTLNn9L1_rCTbZA-p0YafOikcwLwV9mzaBGoae0RkTQ4ibjaWQYiNqCzjcIXzbsgY4cS_ftCksdzExmrOJQreTRHQNOtd16irDATA7rgo-jdFMuET5gGnOJqGYS1G0RTBg1Tp6y4SlVX3wjEMqKBLrBEY0PnQiLUdz9fxY5Odw5CTYPrSZjypMn6skLihAQEJ4QYlrYTfFG1T0Zp8aWoZy2ev-YBw_rwZWjA3X6kIF5vT0bjP-vMHwBV-9IuXxvMmwDicyDv10walCkqfa7qjJhY66lcPBvgxuc_6VBCeOmXXh9YbvTSIPbBMh8sjcXRl_ZI7wSxHk6DVURDHStSGhcly6Oyz-35rY-rLpPWY4AgsR6qsyOUuHhrWd8V04Ic2iRKfKK1-WKm3MZ_BiU7TANFwGd7LD037dLc4OjM8nKbUROJBm_iAr-wyUSh6Jj7v5p2TBSuk7z55zYrbpcP1B7LqcpNSqmNbU9K7cmjfQuXL5kYr6inKMyb_oOw9noQ-h5XMoxlv7q2fnDWX5zCEuGBNkRjsXQ1wyy9nZj4UDFhJI6r3dts38wJF8bFvl-pGKFjaw4RolIe2kdTRxyKOXf5nNUquf9w-AshRE7nnMmOzGC5lI57_wPQ0_Ud3mcr5AQHSSoM2Hs9ZVIpM3_qg_CeWEr7M8V9X6blzDUDtbqVcRhV20gw7aFwfwHAVjPV2fhzmjYafY_msN7z6jrY-KFiaYTlDrplDOPLtD16cNggl-3o-5SAr4_kvdp08z0DwyIJUZ5xIJSsI8s-fESZ3mwx3Vp0Fy6wOrQ7g7D8TnO6vU1jF0V36_fyhAdji4vvHMGVYN8iwSvN1awt37jfG219BfzuEbI-fmvv2ppmkm3FhomlGijCapY0f5urzEgWrLFcobaAA9uSfOtO-NIA4P8Gl2aZxHkwOiFb3uExAWtfHm7ojk3cd0m4Zd7n9ckMrZzVU9ZRieUMdU7ftEVorvAkBdnSlSTx2m23k1r-46Dsh4rKMZEw2XSQrRcryQuuXfrtA9SR4cXISbtoAcGyOv1Wtb8kTj8WCP3gs3lD7gxdcCqAKvCWzormaD6EMPoWmPsixQna0sQFBanFOy0L2oLmQod50a4uawmyCTYIWfPDczcviMaJpq0hFG7c-paI1GsIK7B2JMXLluYC2X2_r5bkjiYf5fY0NTex9s6YnN5ZQRYXrGBpzmG2BpgMcqaod8Q9ZvhaRjYoonmvXcoK_g6EevhRjbxD41RgpMthTI4urc4cYLblGFC3xOWar8TW5YMR3LKBZG803ySx7ZXmwocDxfjWY13xgB4E7CsAllYy--Ttua5cihrOymnKD_IWhvKPDykSP1egAH8g_neN_ZvxIubJdam1k9_bZn3jSlKPXwS98tRosDxTR0kmfCK5qvhMtH4uBoMvFbKpfnODcZ0aEznDz2kkQcvhkVAGBw5VaylikpVwilVGQSO5FmcUXYt9KA10N4clqmIMMBmPoWaifglarTQs1x2Q0IDqZpMrVBSoMDjZuYLgfyd5IA9k8V78AUnwzubTybcSJJcd6gAR30pD3Gg2SvlSbf3d8JD8CqELIXmDqSOwV1sUqfSE2dzYnQOuUxqQisqvyuyZdRh71vMwhMYKSLuTiFtg-1D9GJgYwhsB08s6UZE8jTlXIXTDg7g6xxBXtw7UCoVvtAnHYArJZrdH8oHiucXx9xwSw3UpjKHV9RpDFAHsUI2Vc_ww9lTXgvnkV1hqXY9sRVS3q8GJRPJ0CJGUsXeGr62vLe5wd7KKhl_TzpveA36nDDyo6il7X9z79PRojgSxPMKvZIwhzhIcA1bbdUTCseEUEm6Z-fOWw68I6nps-yFUN63vdzETiMCECAwVYSFSi5ejfdvKeEZZMQKyzmqcS5olM2ipNntBHJxywRrd7FksolFF5Sqxbpmk-ORziUL8hYk9tGLuuYj3o0qFoNxmXOxdH_vc7kzJl9Oym4uNAMvsO6x9Hh1pnA9afoItkD-R2F8YJCSUQbCMPcTTbTLjG9KZU-HgKrEk65QwfrTTffwRFfeZMqhzI591kLhv94K5ct6HSHzSVchrTNcAXi8GXES_qqypa4JVgDMYeHMIywYf7MTk2eDXXXrLUl5ZveAImj6T9LaZM7kybFNP_DZMCKBJ8Wc1lK87Zl0WE9xzDkCWdk-Jw6JqsI0f0vqslTcSZ_bC0qfAeMxiFAXXWIrAOUNGMRNOVw21jznPG0UrxwZVzs6ZEn3H4fplW7anYgOCYxrk7vwBiy06a-AQoUQRwPtpE3JvJ2sB4_CgJOh9KzPj_xJawer331s-38bP6DPZVvMIZZqhic3yW9z2dD6-qhf9hWXPs2-nYo2woD3tM-5lkOJbcpawLRoETdzuUuDeZ0Knk4vxvUrRXpPoVOfmlBQIsueDk8zA1Q4at_3yTdfU8qhG2d0ggPvXp7Pw7Jm_UvPFQr4dBKl6qLBh2ohwZVRGknKvllS6m2af1b4pXIG9VZO7s0uVdv2OMWXfCyhq1jgwuk1l7JS11fQwg9IvbPItLmE2idSOWMwRlI_udWxpxmZuSasKmaGuq25uU3mTasMVOnkir0ZWFV1_IO8HLIR8_DelvxmUIbMqCHgVuhHTvhHUXWj4LcaHlWBaFx0qRullmQ9yZixD1jfwff5M2ajG8sIs8J0WWr4QmkmYWWym6H1srKs1aV3FQtyMR9a8d_2PnsqxbYq3Cx55R0wwGu-dqG-28H9USgb2Aq-HUsZ2_Qp7knBlijZ9JGlsZUKTSmFn8CvSwXOqg6IaGhtnsmW3JYXB2djlTQg32Jl7JdvTwFqj8Nfu4JU1FW2OmY8EOsMA5DDkG4XvDe_ASUIePnRTbXpqv_aPkicxKrrKzjtTyuo4mRNXqf7z4GCRcdgK-1LJN13P12B0qQZM0pXUyBZPQLqWzvjWOVRQR0D5PFuqLFxJ7lTUepkZnYxuhHoZ2fyZkmZDXCCuUjpCA3QB93ZeOzcDA_eycS3CKV_7noeV_UNfsH0wiLzidKt1ZFgUPcHmSHADeRKEMAGWflg7Nt5HzDTuwB7xMfP36lA46acwoTKKhXd2Z4_WPh0urWOdRMeDr9TAWBdzEV615iPtflg67ViBDaQlMzx1YNEfiaeUUORfhwqz4x46CPQrLpRqETovNXxytg1bkJvm8-Lhw5cFkO7AMLzDpuC64exWC5XUFB1nK_uzQr7WjTfmpsqzEB6HbUJLvu81aO8mQf0YRzxzO4drU-jqsQKZlVYqOtTd-62xZ9RW9pFJ65CQ082uLh08RAZqtZE3R8m1OabiJ9itRkSozCK4H_UUAULCry-gg3QqKu6VT7drdpjvtF2kYPn__KqgmQvQ2zis6s7GEVgshmdOfVaU0RYs4l54YflUbfVZqw8b6JVEPuUWTVbXAeDnFsOh5Cvxi6nx4DJcR_AvrinvKzCinLTgTfJY5kASfncBbki14QAIsUmzC2-8RVGkyKk5Iuk3CZDUHSaZwXjcEsIf0roX7jr1J6ObEKYrq9b6erRnmBHD5hGsQscoMGz8jFfQVSfSKZ6c0jLhIfiiC9Tom4Nm2SvxnpLG533TKh57_vNLodC0jdHnh-ct9s6HvYMFRYkI133BQQfwyGnICf5retrEPBTE9Z2Lnx9u1OASR9KRGfLQhpkrO_-OEaZrPVLCnRo4y1vjPJy_h2KPjt5EjV0m_z_WnYQ3ciOo2gBLCunduIoWR-Pzs8607-U8X-QAQ4S0bH94wspHLCovGQIvxUp0ChA2j0NoXk8ZfNYQ-mPyV05jm829Glxh9CfjcLTrtzM4-tkXzjzwURnLhxPzuzJ6Y-MntFf4WTs2g2G5Vbz2geOpFFabYiwdsht9zZ4yBfQ7vBL5WAJJPps_PLxOp9q41Bv3f_V-z9R-GAEati6hrV7Hyi0w69b7U6ft-IQxsbHOIpAYvR_n-Dv3Dtp0-ruC-6U3E-j2qoIZ8ECUjcVNCMHXfNvXJJc_2tPCZUWQ5K4RJ_ygr-HpbbXq7npylKw_7wZqVYarZqlBtc7AOYzVmLS9AYtbhKk1CUEP0mH2ZKg7RAzC4_KP2ayxAslGpgq-x77T6IZd8WRpNlQ';

/** The accepted words, unpacked, in alphabetical order. */
export const WORDS = [];
for (const [piece] of ACCEPTED.matchAll(/[A-Z][a-z]*/g)) WORDS.push((WORDS.at(-1) ?? '').slice(0, 6 - piece.length) + piece.toUpperCase());

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const ANSWERS = [];
for (let i = 0, mix = 7919; i < DAYS.length; i += 3) {
  mix = (Math.imul(mix, 48271) >>> 0) % 262144;
  const [a, b, c] = [0, 1, 2].map((k) => DIGITS.indexOf(DAYS[i + k]));
  ANSWERS.push(WORDS[(a * 4096 + b * 64 + c) ^ mix]);
}

const words = new Set(WORDS);
export const isWord = (guess) => words.has(guess);
