// What no loop of letters may read, round it one way or the other: slurs and obscenities from published lists, in ROT13 so
// that nobody has to read them here. One that holds another inside it is left out.
const HIDDEN = `
abapr abbo abegr abex abink abo abt afsj ahggl ahxr ahyno alnfu alzcu anaal anapl anapr anfgg anmv anxrq arc areqb areql arex arjo arpeb arrx arteb
artre aryyl avawn avc avddn avpxn avt avyyn avzol aybt bbtyr bbx beny betl betn betvrf bfnzn bgnxh bqgnn bsnl btqnl bvaxn bvyre bxvr byngn byyvr bzst
cbapl cbapr cbax cbb cbea cbeen cbexv cbib cbkl cbp cbuz cbynp cbynx cbz ceba cent cep cevp cgup chavp chax chff chfjn chfl chgb chgm chgn chhxr chor
chovp chq chxr chyn clyba cnafl cnagl cnagv cnax cncr cnfgl cngfl cnja cnjo cnjt cnlb cnqql cntna cnx cnyv crei crepl crffv crnfu crqb crr crys cuhd
cuhp cuhq cuhx cuo cvff cvkl cvkvr cvmqn cvpxn cvxl cvzc cwbex cybax cybq dhr dhvz dhyg dnera ebnpu ebtre ebvq egsa egsz ehfxl ehor ehzc ejaw enaqb
enaql enatn encr eneg enlnu enqtr ensvr envgn eone eos erer errr erssb ervpu evab evpre fabbg fabg fapn favmm fbaal fbbe fbbgl fbhgvr fbibx fbno fbq
fbsgl fbunv fcebt fcevt fcnht fcnm fcnp fcnt fcret fcrez fcrq fct fcvp fcvx fdhn fdhvg fdru fgna fgnfv fgntt fhpp fhxn fhyxl fhyyn fjbu fjvar fnaqz
fngna fnne fnnyn fnqbz fnqqb fnqvf fnzzl fpebg fpebng fpeho fpent fperj fpnax fpnt fpnyl fpuzb fratn frccb frepba frk frzra fubgn fubjl fuerj fuerx
fug fulg funeg fung funi funzh furez fuuvg fuvff fuvg fuvm fuvony fuvyy fvffl fvoru fvpxb fvrir fvzc fwj fxhax fxjr fxnax fxrg fxrrg fxvgr fybcl fyhag
fyhg fyni fynt fzhg fznfu fzq fzsu fzzsu gag gao gaq gbax gbbgf gbffre gbnql gbssl gbwb gebba gebyy gencb genzc gheq ghex ghful ghool gjhag gjng gjrr
gjvax glxr gneq gnjal gnss gnvt gqfre gree gres grfgr grng grrgf gruz grzh gubg gubznf gvax gvg gvs gvz hevar hfnzn hpx htyl hxebc ibqxn ibybj ibyql
ifb ihyin inaln ivggh ivoe ivpul jbax jbc jbt jbxre jhapu jhff jhon jhznb jnat jnax jneg jneo jno jnyg jnzra jraql jrgo jrro jubc jubne junfu juryc
juvg juvm jvab jvsvr jvttn jvyyl jvzc kgp kkk kobg ksybc kvna kxjr lbo lbx lhgm lhgr lnax lnbv lnepb lnubb lnxxn lnzb lrq lrxxr lvq lvssl mbg mbo mhpp
mhyh mrr mvb mvgfb naavr nahf nany natel natvr natyb natyk navzh neefr nefr nefvz neno nepul netvr nevna nezb nff nfhe nfs nfuxv nfvna ngfv ngz njsy
nleno nlve nna nob noerx nonn noob nop norrq npno npx nquq nsh nubyr nvab nvfu nvqfl nvqfre nyob nyyn nzpvx nzqx nzrwb obbgl obbo obbql obet obex
obfpu obfun obnat obnol obobg obpur obre obtna obzo obzq ofb ofq ogsb ohat ohffl ohfgl ohgbu ohgg ohoon ohqbb ohre ohsgl ohssl ohu ohyr ohz ojp olqyb
onawb onc ones onny onoh onxev onyql onzc onzzn ooj oop oqf oraal orex orfbz orp orz osp osq osr osse ounxg ovag ovapu ovgpu ovqql ovqrg ovurg ovzob
oyhrl oylng oylnq oynap oynk oynut oynx oyvne oyvzc ozn pagf pagm pahg pavyr pbapu pbatv pbba pbbmr pbbs pbbyl pbecb pbk pbpx pbubt pburr pbx pbybe
pbzob pbzzb pcg pebpx pef pehss penab penc penxn pevc pfy phaa phag phfuv phyg phz plxn pnmmb pnoeba pnony pnp pnwha pos ppni pubnq pubqn pubqr pubyb
pubyn puenn puhey puhq puht puhw punax puni punz pura puvat puvax puvzc pvcn pvffl pvonv pvpz pvtf pynax pyvg pyvu qae qao qbat qbax qbbfu qbbz qbcr
qbevf qbex qbhpur qbtna qehax qez qfy qgs qhaal qholn qhoob qhpur qhzo qiqn qjnes qjrz qlxr qlz qnccn qnexl qnltb qnsa qntb qnza qnzn qnzs qpo qqf
qrgu qrivy qrnsb qrtb qvatr qvax qvefn qvgm qviil qvk qvpx qvrtb qvyqb qvys qypx rarzl rarzn rbc reb refr rfnq rfunl rhffe riy rppuv rqbz rqtne rssre
rxgb ryzb rzzrg sbeav sbgmr sbhgl sbhgre sblvz sbnq sbo sbpx sbx senhq sernx serq sevgm sevt sfpx sgf sgi sgj sgzsj shcn shd shgm shk shnex shone shp
shq shttb shtzn shu shwb shx sjz slgo sln sls slz snaal snaar snagv snall snc sneg snex sngfb snggl sngnu snk snqgl snqtn snqtr snra snsb snt snvt
snxve sphx sqg srpny srprf srpx srt srxh sry srzzr ssf sttbg stv svban svc svhzr svn svo svpx svsv svtzb svygu swo sybb syres szfgy szy tbba tbbrl
tbbyl tben tbev tbex tbl tbool tbpx tbvg tbyyl tbzre tdc tebax tebcr tebff tebr tgsb tgsvu thag theb theh thffl thgxn thng tho thth thvmv thvqb thwwh
thygv thzol tlbcb tlc tnaqh tnars tneob tnfzn tnjgu tnlob tnlre tnlzb tnoyr traqvr trav trgg trpx trrxl tsl tsr tubhy tubqh turl tvc tvfz tvg tvyrnq
tvys tvzc tybvq tynmr tyrrg tznso tzsh uavp ubax ubba ubbe ubbre ubeal ubev ubex ubfre ubgrc ubhg ubiry ubner ubob ubqnq ubrf ububy ubzb ugs uha uhffl
uhfxl uhmm uhv ujvgr ulzra ulzvr unbyr uncn uneqb unqwv unt unwv unwwv unznf uovp uragnv ureeb urfur urmob uror urro urvy uryy uvaxl uvccb uvi uvpx
uvttn uvzob vafrfg vaprfg vaqba vaqbt vawha vbs vdpry vdyrg vfns vfnv vina vmml vmmng vqrsx vqsx vqtnf vqvbg vua vxjr vxr vyf wbb wbpx wbrl whaxl whtf
whttf whvfu wnc wnsb wnsn wnt wnxha wreel wrex wrfhf wrj wrm wrohf wroln wrrg wrss wsp wsqv wsx wsy wvff wvfvz wvfz wvg wvir wvm wvool wvt wvunq wvyy
xaa xbgrk xenc xenhg xfre xhag xhejn xhenp xhfuv xhtry xhx xhz xjn xlbcb xlf xlxr xnat xnera xngjn xnpnc xnsve xnxvr xnyh xnyne xri xrono xunxv xuvn
xvax xvex xvnfh xvxv xvyy xxx xyhgm ybbal ybfre yeq yhax yhfg yhfre yhiil yhoen yhtna yjaw ylapu ynaxl ynec yneqb yngva ynovn yntin ynzre you ypf yrf
yrm yro yst ytgi ytogc yvooh yvtzn yvzl yvzrl ywos yzab yzib yznb yzo yzqb zbat zbbfr zbeba zbhaq zbovx zbpxl zbsb zbttl zbvq zbxl zbxr zbyy zbzb
zbzva zbzzl zfqap zfz zhag zhapu zhfx zhgg zhgun zhmnx zhss zhth zhu zhvr zhzh znary znetn znlb znqnz zntng znuh znxrz znyyh znzf znzvy znzzl zppne
zpwbo zreq zrgu zrkre zrrwn zrss zrzr zsre zsvat zttbe zttre zvak zvanu zvat zviil zvoha zvpx zvreqn zvtn zvys zvzfl zvzob
`;
const UNREAD = HIDDEN.trim()
  .split(/\s+/)
  .map((word) => word.toUpperCase().replace(/[A-Z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 65 + 13) % 26) + 65)));

/** Whether letters lying in this order on a loop spell nothing unkind to someone who reads round it. */
export function readsWell(letters) {
  // Round once and on, but no letter is read twice.
  const round = letters + letters;
  const back = [...round].reverse().join('');
  return !UNREAD.some((word) => word.length <= letters.length && (round.includes(word) || back.includes(word)));
}
