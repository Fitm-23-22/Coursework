import { Routes, Route } from 'react-router'
import Home from './pages/Home'
import Dataset from './pages/Dataset'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/dataset/:id" element={<Dataset />} />
    </Routes>
  )
}
