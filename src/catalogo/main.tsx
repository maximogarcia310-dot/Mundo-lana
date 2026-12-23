import '@fontsource-variable/figtree/wght.css'
import '@fontsource-variable/gabarito/wght.css'
import '../estilos.css'
import './catalogo.css'
import { render } from 'preact'
import { Catalogo } from './catalogo.tsx'

render(<Catalogo />, document.getElementById('app')!)
