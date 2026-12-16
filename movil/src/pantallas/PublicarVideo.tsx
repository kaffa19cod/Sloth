/**
 * «Publicar» de un video, en el celular: lo mismo que `web/src/Publicar.tsx` (`server/publicar.ts`) para quien sube sus
 * videos a mano desde el teléfono. Enseña la miniatura y `publicar.md` por red, con «Copiar» en cada texto, deja cambiarlo
 * y marca el video como programado a mano, para filtrarlo en «Mis videos». Un video sin entrega se prepara aquí. El video
 * se baja o se comparte desde el reproductor.
 */
import { useEffect, useState } from 'react'
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import * as Clipboard from 'expo-clipboard'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { partesDePublicar, type PublicarVideo as Estado } from '../../../shared/canales'
import { api, urlDe } from '../api'
import { Icono } from '../Icono'
import type { Rutas } from '../rutas'
import { c, radio } from '../tema'
import { Aviso, Boton, Cargando, Titulo } from '../ui'

export function PublicarVideo({ route, navigation }: NativeStackScreenProps<Rutas, 'PublicarVideo'>) {
  const { video } = route.params
  const abajo = useSafeAreaInsets().bottom
  const [estado, setEstado] = useState<Estado | null>(null)
  const [error, setError] = useState('')
  const [preparando, setPreparando] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [copiado, setCopiado] = useState('')
  const q = `ruta=${encodeURIComponent(video.ruta)}`

  useEffect(() => {
    let vivo = true
    api<Estado>(`/api/publicar?${q}`).then((e) => vivo && setEstado(e), (e) => vivo && setError(e.message))
    return () => void (vivo = false)
  }, [q])

  async function hacer(pedido: Promise<Estado>) {
    setError('')
    try {
      setEstado(await pedido)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }
  async function preparar() {
    setPreparando(true)
    await hacer(api<Estado>('/api/publicar/preparar', { ruta: video.ruta }))
    setPreparando(false)
  }
  function copiar(clave: string, texto: string) {
    void Clipboard.setStringAsync(texto).then(
      () => (setCopiado(clave), setTimeout(() => setCopiado((x) => (x === clave ? '' : x)), 1500)),
      () => setError('No se pudo copiar.')
    )
  }

  if (!estado) return error ? <View style={s.raiz}><View style={{ padding: 16 }}><Aviso texto={error} /></View></View> : <Cargando texto="Buscando su carpeta…" />

  const partes = estado.md ? partesDePublicar(estado.md) : null
  const fecha = estado.aMano ? new Date(estado.aMano).toLocaleDateString('es', { day: 'numeric', month: 'short' }) : ''
  const campo = (clave: string, nombre: string, texto: string) => (
    <View key={clave} style={s.campo}>
      <View style={s.campoCabeza}>
        <Text style={s.etiqueta}>{nombre}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Copiar ${nombre}`} hitSlop={8} onPress={() => copiar(clave, texto)} style={({ pressed }) => [s.copiar, pressed && { opacity: 0.6 }]}>
          <Icono de={copiado === clave ? 'palomita' : 'copiar'} color={c.amber} tam={16} />
          <Text style={s.copiarTexto}>{copiado === clave ? 'Copiado' : 'Copiar'}</Text>
        </Pressable>
      </View>
      <Text style={s.texto} selectable>
        {texto}
      </Text>
    </View>
  )

  return (
    <ScrollView style={s.raiz} contentContainerStyle={[s.contenido, { paddingBottom: abajo + 16 }]} keyboardShouldPersistTaps="handled">
      <View style={s.cabeza}>
        <Image
          source={{ uri: urlDe(estado.miniatura ? `/api/publicar/miniatura?${q}` : `${video.src}&cuadro`) }}
          style={[s.miniatura, { aspectRatio: video.vertical === false ? 16 / 9 : 9 / 16 }]}
          resizeMode="cover"
        />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.titulo} numberOfLines={3}>
            {video.titulo}
          </Text>
          {estado.entrega && <Text style={s.nota}>{estado.miniatura ? 'Con su miniatura y publicar.md en su carpeta de la computadora.' : 'Sin miniatura en su carpeta.'}</Text>}
        </View>
      </View>

      {!estado.entrega ? (
        <>
          <Text style={s.nota}>Este video aún no tiene su carpeta para publicar. La Fábrica la arma con el video, su miniatura y los textos para cada red, que escribe tu agente con su guion.</Text>
          <Boton texto={preparando ? 'Preparando… (puede tardar un minuto)' : 'Preparar para publicar'} tipo="primario" ocupado={preparando} onPress={() => void preparar()} />
        </>
      ) : editando !== null ? (
        <>
          <TextInput style={s.editor} value={editando} onChangeText={setEditando} multiline textAlignVertical="top" autoCorrect={false} />
          <View style={s.botones}>
            <Boton texto="Cancelar" tipo="quieto" onPress={() => setEditando(null)} style={{ flex: 1 }} />
            <Boton texto="Guardar" tipo="primario" onPress={() => void hacer(api<Estado>('/api/publicar/md', { ruta: video.ruta, md: editando })).then((ok) => ok && setEditando(null))} style={{ flex: 1 }} />
          </View>
        </>
      ) : partes ? (
        <>
          {partes.titulo && campo('titulo', 'Título del video', partes.titulo)}
          {partes.redes.map((r) => (
            <View key={r.red} style={{ gap: 8 }}>
              <Titulo>{r.red}</Titulo>
              {r.campos.map((x, i) => campo(`${r.red}-${i}`, x.nombre, x.texto))}
            </View>
          ))}
          <Boton texto="Cambiar los textos" icono="lapiz" tipo="quieto" onPress={() => setEditando(estado.md ?? '')} />
        </>
      ) : (
        <>
          <Text style={s.nota}>Falta publicar.md: los títulos, la descripción y los tags de cada red.</Text>
          <Boton texto={preparando ? 'Escribiendo… (puede tardar un minuto)' : 'Escribir publicar.md'} tipo="primario" ocupado={preparando} onPress={() => void preparar()} />
        </>
      )}

      <Aviso texto={error} />

      {estado.aMano ? (
        <View style={s.botones}>
          <Text style={[s.nota, { flex: 1, color: c.ok }]}>{`Programado a mano el ${fecha}`}</Text>
          <Boton texto="Deshacer" tipo="quieto" onPress={() => void hacer(api<Estado>('/api/publicar/a-mano', { ruta: video.ruta, si: false }))} />
        </View>
      ) : (
        <Boton texto="Ya lo programé a mano" icono="palomita" tipo="primario" onPress={() => void hacer(api<Estado>('/api/publicar/a-mano', { ruta: video.ruta, si: true }))} />
      )}
    </ScrollView>
  )
}

const s = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: c.bg },
  contenido: { padding: 16, gap: 14 },
  cabeza: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  miniatura: { width: 96, borderRadius: 8, backgroundColor: c.panel2 },
  titulo: { color: c.text, fontSize: 17, fontWeight: '700' },
  nota: { color: c.muted, fontSize: 13, lineHeight: 18 },
  campo: { gap: 6, backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, borderRadius: radio, padding: 12 },
  campoCabeza: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  etiqueta: { color: c.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  copiar: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  copiarTexto: { color: c.amber, fontSize: 13, fontWeight: '600' },
  texto: { color: c.text, fontSize: 14.5, lineHeight: 20 },
  editor: { minHeight: 320, backgroundColor: c.panel, borderColor: c.line, borderWidth: 1, borderRadius: radio, color: c.text, padding: 12, fontSize: 14, lineHeight: 20 },
  botones: { flexDirection: 'row', gap: 10, alignItems: 'center' }
})
