/**
 * «Mis videos»: los terminados de todos los estilos, del más nuevo al más viejo, con su portada. Tocar uno lo abre. Se
 * filtran por forma, por canal (el de su hilo, si alguno tiene) y por si ya los programaste, en redes o a mano («Publicar»).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import type { VideoHecho, VideosDeTodos } from '../../../shared/types'
import type { CanalesApi } from '../../../shared/canales'
import { api, urlDe } from '../api'
import { Elegir } from '../Elegir'
import type { Rutas } from '../rutas'
import { useFabrica } from '../lafabrica'
import { c } from '../tema'
import { Aviso, Cargando, Segmento, Vacio } from '../ui'

const duracion = (s?: number) => (s === undefined ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`)

export function Videos() {
  const navigation = useNavigation<NativeStackNavigationProp<Rutas>>()
  const { cards, sessions } = useFabrica()
  const [todos, setTodos] = useState<VideosDeTodos>()
  const videos = todos?.videos
  const [error, setError] = useState('')
  const [tirando, setTirando] = useState(false)
  const [forma, setForma] = useState<'todos' | 'vertical' | 'horizontal'>('todos')
  const [programacion, setProgramacion] = useState<'todos' | 'falta' | 'hecho'>('todos')
  const [canal, setCanal] = useState('')
  const [canales, setCanales] = useState<CanalesApi['canales']>([])

  const leer = useCallback(() => api<VideosDeTodos>('/api/videos').then((r) => (setTodos(r), setError('')), (e) => setError(e.message)), [])
  useEffect(() => void leer(), [leer])
  useEffect(() => void api<CanalesApi>('/api/canales').then((r) => setCanales(r.canales ?? []), () => {}), [])
  // Al volver de «Publicar», la marca de programado pudo cambiar.
  useEffect(() => navigation.addListener('focus', () => void leer()), [navigation, leer])

  // El canal de cada video es el de su hilo; el filtro solo sale si alguno tiene canal.
  const canalDeHilo = useMemo(() => new Map(sessions.flatMap((x) => (x.canal ? [[x.id, x.canal] as const] : []))), [sessions])
  const canalDe = (v: VideoHecho) => (v.sessionId ? canalDeHilo.get(v.sessionId) : undefined)
  const canalesConVideos = canales.filter((k) => (videos ?? []).some((v) => canalDe(v) === k.id))
  const canalVale = canalesConVideos.some((k) => k.id === canal) ? canal : ''
  const programado = (v: VideoHecho) => !!todos?.aMano?.includes(v.ruta) || !!todos?.redes?.programados?.includes(v.ruta)
  const vistos = (videos ?? []).filter(
    (v) =>
      (forma === 'todos' || (forma === 'vertical' ? v.vertical !== false : v.vertical === false)) &&
      (!canalVale || canalDe(v) === canalVale) &&
      (programacion === 'todos' || programado(v) === (programacion === 'hecho'))
  )

  if (!videos) return error ? <View style={s.raiz}><View style={{ padding: 16 }}><Aviso texto={error} /></View></View> : <Cargando texto="Juntando tus videos…" />

  return (
    <FlatList
      style={s.raiz}
      data={vistos}
      numColumns={3}
      keyExtractor={(v) => v.ruta}
      contentContainerStyle={s.lista}
      columnWrapperStyle={{ gap: 4 }}
      refreshControl={<RefreshControl refreshing={tirando} tintColor={c.amber} onRefresh={() => (setTirando(true), void leer().finally(() => setTirando(false)))} />}
      ListHeaderComponent={
        <View style={s.cabeza}>
          <Segmento
            valor={forma}
            opciones={[
              { id: 'todos', texto: `Todos · ${videos.length}` },
              { id: 'vertical', texto: 'Verticales' },
              { id: 'horizontal', texto: 'Horizontales' }
            ]}
            onCambio={setForma}
          />
          <Segmento
            valor={programacion}
            opciones={[
              { id: 'todos', texto: 'Todos' },
              { id: 'falta', texto: 'Por programar' },
              { id: 'hecho', texto: 'Programados' }
            ]}
            onCambio={setProgramacion}
          />
          {canalesConVideos.length > 0 && (
            <Elegir
              etiqueta="Canal"
              valor={canalVale}
              opciones={[{ id: '', texto: 'Todos' }, ...canalesConVideos.map((k) => ({ id: k.id, texto: k.nombre || 'Sin nombre' }))]}
              onCambio={setCanal}
            />
          )}
          <Aviso texto={error} />
        </View>
      }
      ListEmptyComponent={<Vacio icono="video" titulo="Aún no hay videos" texto="Los videos que terminen tus hilos salen aquí, listos para guardar o compartir." />}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.titulo}
          onPress={() => navigation.navigate('Reproductor', { video: { src: item.src, titulo: item.titulo, archivo: item.archivo, vertical: item.vertical, ruta: item.ruta } })}
          style={({ pressed }) => [s.celda, pressed && { opacity: 0.7 }]}
        >
          <Image source={{ uri: urlDe(`${item.src}&cuadro`) }} style={s.portada} resizeMode="cover" />
          <View style={s.pie}>
            <Text style={s.titulo} numberOfLines={1}>
              {item.titulo}
            </Text>
            <Text style={s.detalle} numberOfLines={1}>
              {[programado(item) ? 'Programado' : cards.find((x) => x.id === item.cardId)?.title, duracion(item.segundos)].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </Pressable>
      )}
    />
  )
}

const s = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: c.bg },
  lista: { padding: 8, gap: 4 },
  cabeza: { gap: 8, padding: 8, paddingBottom: 10 },
  celda: { flex: 1 / 3, backgroundColor: c.panel, borderRadius: 8, overflow: 'hidden' },
  portada: { width: '100%', aspectRatio: 9 / 16, backgroundColor: c.panel2 },
  pie: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 6, backgroundColor: 'rgba(15, 14, 12, 0.7)' },
  titulo: { color: c.text, fontSize: 11.5, fontWeight: '600' },
  detalle: { color: c.muted, fontSize: 10.5 }
})
