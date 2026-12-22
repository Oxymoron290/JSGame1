var express = require('express')
var app = express()
  const port = process.env.PORT || 3000;

//app.get('/', (req, res) => { res.send('hello world') })
app.use(express.static('public'))
app.use('/js', express.static('node_modules/three/build'))
app.use('/js', express.static('node_modules/three/examples/js'))

app.listen(port, () => console.log(`Web Server is listening on port ${port}!`))