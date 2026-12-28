// Six areas that govern themselves inside a country on the United Nations' map: name, the country's code, and outlines packed as atlas.js
// reads them, a space between them. They are for the finger only and never drawn: a tap there counts for the country, and is told by
// name. Outlines: Natural Earth 1:10 million, disputed areas, public domain.
const AREAS = `
Kosovo|RS|Zo9yOR!]&o!{%s&)w!e%U&v&!t+z(Y%R(*Z%W%u)e!e&])^!X&y%3{%R!^(U%_!{,[%a(g%q(h%r!P%b)h)h&#U*d!V%]&P!x!p&]!:b&W(Y(NS*u)&X%v!l,T!LV)b*f!m!Q({&f!T%z&R(4o+]&Du%t%f!S-k&U%V*X%R%i)w!U!P%Y%P%[&o!k+S!q&c&z(b!_%]%n&Y&s!x(
Somaliland|SO|YyX!XV0]%(m+{%W&DV*;{!Q!]*MZ%b%c&;p%O&w-Mb,.T(O!W+n&Y+?l,](P,h*w)T%j([&m)U&T*[!o&g!Y)F^&T&j%Jv(U!q)]!_(z![!Ed%a%Z%)q&g&P(a!j(q&b(Y!h%>y&Y&m/h*s!P%x%+v*Dm+P%k)Fg&+^)s%c/R-x(_&Z(n&c&Y(f(a(g&u*b(u([!X)w&x!j%g%m&z!p2p:a!m&e&V%Gb%_%R%]%c)d%Y!Y%z(t&l(<Z(W%s)n)Z(z!f%v!W)]!Y!h)u!Je!_!a+n!z%S%Ki%z%Y%R*O*i&d&%w4[3t!O!Y<y+o@c-a4^)_?U-SJp0o%^!O6#g@#q4_=V/y4q4_=#_C#y8#_C
Northern Cyprus|CY|zrHwxIW)m(2n&{%l&S(*n&Y(z-y(U(y%U*s%.U%{/t(b*e!_%{!b(u!^-t%_%2q)n%r.a!a1h!Y&)z*t!Dt%1t(z%g&Y&a!s%X%X/Y(a(Lt)[!z&n!j&r(#q!P-W!Y%f!W%c!V)S%[*=
Abkhazia|GE|mjQ!SqR!l*k!k)V!Y&/f0V!o)m%V%c%p(&h(z!u+#_*r&Z*t!R(Q%{+a!e/T&]*=q![!a&r*_)S!f)T%[%r(T&e&y%NS*u!a%g!s(.Q,c!l&o&U(2x)O-i%4[,V%d&{!O%a&a%x.])P&e*a%Y*e(T%x-t!b!Q!v)y*b!h&a(Ny(
South Ossetia|GE|c_S!gYR![!x%k)R%e&t%V!f%Kz*LY&Z&Mr%p%V!v(n+AS%h%Z&S%LS%s%#p&S%i%R%U%o&Q%l!p&u!8]%Z&Kp&L]&7V&X&0U%i%V!#z&R%i%b!^%X.m(R%c(S+_)Y+U!^)x%h%Z!X*LU!i%O(y%^!n!
Transnistria|MD|m^DZ_V!g%O,O!l&P(a%V(,n%W%_*x!Q%m(a&l&@T)l!^%O!v!g&@[&n%_%b&n%V!U&V&W&1V%a(P&p&Bw(z!r!b%w%#R&x%[(z(R%S&,c)W(i!Q(d.O%j%i!X)^!f(^&y*:s(X%h&w&j)S!p!X%o!v%0l*r!T(O(W&[!n%t&n%[&q!z&Y)Q)d(i%Y!g%t&X)CQ(W&&]*c(0Z!f*P&?U(X!U%y&c!b%[(Gg*v(
`;
export const WITHIN = (unpack) =>
  AREAS.trim()
    .split('\n')
    .map((row) => row.split('|'))
    .map(([name, country, rings]) => ({ name, country, rings: rings.split(' ').map(unpack) }));
