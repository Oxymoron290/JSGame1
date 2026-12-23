var express = require('express')
var fs = require('fs').promises
var path = require('path')
var app = express()
  const port = process.env.PORT || 3000;

app.get('/api/assets', async (req, res, next) => {
    try {
        const root = path.join(__dirname, 'public')
        const directories = [path.join(root, 'assets')]
        const models = []
        const materials = []
        const modelExtensions = new Set(['.obj', '.fbx', '.gltf', '.glb', '.dae', '.stl', '.3ds'])

        while (directories.length) {
            const directory = directories.pop()
            const entries = await fs.readdir(directory, { withFileTypes: true })
            for (const entry of entries) {
                const file = path.join(directory, entry.name)
                if (entry.isDirectory()) directories.push(file)
                else if (entry.isFile()) {
                    const extension = path.extname(entry.name).toLowerCase()
                    const relative = path.relative(root, file).split(path.sep).join('/')
                    if (modelExtensions.has(extension)) models.push(relative)
                    else if (extension === '.mtl') materials.push(relative)
                }
            }
        }
        res.json({ models: models.sort(), materials: materials.sort() })
    } catch (error) {
        next(error)
    }
})

//app.get('/', (req, res) => { res.send('hello world') })
app.use(express.static('public'))
app.use('/three/build', express.static('node_modules/three/build'))
app.use('/three/addons', express.static('node_modules/three/examples/jsm'))

app.listen(port, () => console.log(`Web Server is listening on port ${port}!`))